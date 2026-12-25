"""Carry one SSH channel to the Docker client of one disposable container. Nothing is logged.

The trusted supervisor creates the container before bridge() and removes it after stop(): killing the
client here does not stop the container. Only the supervising thread kills, reaps and closes.
Failures raise member_linux.Rejected with a fixed code, never the text of the original error.
"""
import os
import re
import select
import subprocess
import threading
from functools import partial

from member_access import quiet
from member_linux import Rejected, require
from member_runtime import DOCKER, step

# No inherited variable. The missing home also hides any client config, context or proxy.
ENV = {'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent'}
CHUNK = 32768
TICK = 0.1


class Bridge:
    """Each direction holds one chunk at most: a slow side fills the pipe or the SSH window, then the other waits."""
    def __init__(self, process, channel):
        self.process = process
        self.channel = channel
        self.stopping = threading.Event()
        self.exited = threading.Event()
        self.finished = threading.Event()
        self.outputs = [self.thread(self.send, process.stdout, channel.sendall),
                        self.thread(self.send, process.stderr, channel.sendall_stderr)]
        self.input = self.thread(self.receive)

    def thread(self, pump, *args):
        return threading.Thread(target=self.guard, args=(partial(pump, *args),), daemon=True)

    def guard(self, pump):
        if not quiet(pump):
            self.stopping.set()

    def start(self):
        for pump in (*self.outputs, self.input):
            pump.start()
        threading.Thread(target=self.supervise, daemon=True).start()

    def send(self, pipe, sendall):
        poller = select.poll()
        poller.register(pipe, select.POLLIN)
        while not self.stopping.is_set():
            # Read before polling: once the client has exited, an empty pipe is fully drained.
            exited = self.exited.is_set()
            if poller.poll(TICK * 1000):
                data = os.read(pipe.fileno(), CHUNK)
                if not data:
                    return
                sendall(data)
            elif exited:
                return

    def receive(self):
        pipe = self.process.stdin
        poller = select.poll()
        poller.register(pipe, select.POLLOUT)
        try:
            data = self.channel.recv(CHUNK)
            while data and not self.stopping.is_set():
                # A ready pipe accepts PIPE_BUF bytes without blocking.
                if poller.poll(TICK * 1000):
                    data = data[os.write(pipe.fileno(), data[:select.PIPE_BUF]):] or self.channel.recv(CHUNK)
        except BrokenPipeError:
            # The client reads no more, but its output may still be draining.
            pass
        finally:
            # Half close: the outputs go on until the client exits.
            pipe.close()

    def lost(self):
        return self.channel.closed or self.stopping.is_set()

    def supervise(self):
        process, channel = self.process, self.channel
        while process.poll() is None and not self.lost():
            self.stopping.wait(TICK)
        self.exited.set()
        while any(pump.is_alive() for pump in self.outputs) and not self.lost():
            self.stopping.wait(TICK)
        # SIGKILL: Docker would forward SIGTERM to the container and keep waiting.
        quiet(process.kill)
        code = process.wait()
        if not self.lost():
            # A signal is reported as a shell does. SSH has no negative status.
            quiet(partial(channel.send_exit_status, code if code >= 0 else 128 - code))
        self.stopping.set()
        # Wakes every pump that waits on the channel.
        quiet(channel.close)
        for pump in (*self.outputs, self.input):
            if pump.is_alive():
                pump.join()
        for pipe in (process.stdin, process.stdout, process.stderr):
            quiet(pipe.close)
        self.finished.set()

    def stop(self):
        """Safe to call again and from several threads. Returns once the client is reaped and the channel closed."""
        self.stopping.set()
        if not self.finished.wait(2):
            # The peer no longer reads and blocks the close message itself. This transport has no other channel.
            quiet(self.channel.get_transport().close)
        require(self.finished.wait(5), 'bridge-stop')


def bridge(cid, channel, *, spawn=subprocess.Popen):
    """Attach the channel to the created container cid and return stop()."""
    require(type(cid) is str and re.fullmatch('[0-9a-f]{64}', cid), 'container-id')
    step('channel', channel.settimeout, None)
    process = step('docker-client', partial(
        spawn, [DOCKER, 'start', '-a', '-i', cid], shell=False, env=dict(ENV), bufsize=0,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE))
    link = Bridge(process, channel)
    if not quiet(link.start):
        # The supervising thread starts last, so it is not running: do its work here.
        link.stopping.set()
        link.supervise()
        raise Rejected('bridge-start')
    return link.stop
