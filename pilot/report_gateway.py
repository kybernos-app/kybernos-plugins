"""One active export per authenticated chat. Never accept a principal from a worker."""
import secrets
from report_tool import SessionTools


class ChatReports:
    def __init__(self,broker):
        self.broker=broker
        self.sessions={}
        self.ready={}

    async def bind(self,worker,session,authorization):
        connection=await SessionTools.bind(self.broker,authorization)
        if not session or session in self.sessions: raise PermissionError()
        self.sessions[session]=(worker,authorization,connection)

    def lookup(self,worker,session):
        record=self.sessions.get(session)
        if not record or record[0] is not worker: raise PermissionError()
        return record

    async def prepare(self,worker,session):
        _,_,connection=self.lookup(worker,session)
        result=await connection.call('projects_report',{})
        self.ready[session]=result['id']

    def available(self,worker,session,authorization):
        record=self.sessions.get(session)
        return bool(record and record[0] is worker and session in self.ready
                    and secrets.compare_digest(authorization.encode(),record[1].encode())
                    and record[2].report.available())

    async def take(self,worker,session,authorization):
        if not self.available(worker,session,authorization): raise PermissionError()
        _,_,connection=self.lookup(worker,session)
        result=await connection.call('projects_read_report',{'id':self.ready[session]})
        self.ready.pop(session,None)
        return result['csv']
