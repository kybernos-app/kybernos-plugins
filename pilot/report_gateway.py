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

    async def take(self,worker,session,authorization):
        _,token,connection=self.lookup(worker,session)
        if not secrets.compare_digest(authorization.encode(),token.encode()) or session not in self.ready:
            raise PermissionError()
        result=await connection.call('projects_read_report',{'id':self.ready[session]})
        self.ready.pop(session,None)
        return result['csv']
