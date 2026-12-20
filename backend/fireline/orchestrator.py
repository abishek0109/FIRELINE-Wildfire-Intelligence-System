"""In-process event bus and deterministic seven-agent proposal orchestrator."""
from __future__ import annotations
from datetime import datetime, timezone
from uuid import uuid4
from .engines import fireguard, fireshield

class LocalEventBus:
    """Prototype event bus; bounded in-memory history, no durability guarantee."""
    def __init__(self): self.events:list[dict]=[]
    def publish(self,incident_id:str,event_type:str,producer:str,payload:dict,correlation_id:str)->dict:
        event={"event_id":str(uuid4()),"incident_id":incident_id,"event_type":event_type,"producer_agent":producer,"schema_version":"1.0","occurred_at":datetime.now(timezone.utc).isoformat(),"received_at":datetime.now(timezone.utc).isoformat(),"source_status":payload.get("source_status","SIMULATED"),"payload":payload,"correlation_id":correlation_id,"causation_id":None}
        self.events.append(event); self.events=self.events[-500:]; return event

def run_coordination(incident_id:str,active_fire_cells:list[tuple[int,int]],assets:list[dict],resources:list[dict],tasks:list[dict],source_status:str="SIMULATED",version:int=1)->dict:
    run_id=str(uuid4()); bus=LocalEventBus(); outputs=[]
    def emit(agent:str,result:dict,status:str="COMPLETED"):
        out={"agent":agent,"status":status,"input_version":version,"output_version":version,"created_at":datetime.now(timezone.utc).isoformat(),"result":result}
        outputs.append(out);bus.publish(incident_id,"AGENT_ASSESSMENT_COMPLETED",agent,{"source_status":source_status,"output_version":version,"status":status},run_id);return out
    # Fire behaviour and risk zoning use the shared grid state.
    fire=emit("fire_behaviour",{"active_fire_cells":len(active_fire_cells),"priority":"HIGH" if active_fire_cells else "MONITOR","source_status":source_status})
    shield=fireshield(resources,tasks)
    allocation=shield["result"]["allocation"]
    alloc=emit("resource_allocation",allocation,"COMPLETED" if resources else "DEGRADED")
    guard=fireguard(assets,active_fire_cells)["result"]
    protection=emit("evacuation_protection",guard,"COMPLETED" if assets else "UNAVAILABLE")
    # Missing route/safety evidence blocks a task from becoming an actionable field order.
    safe_tasks=[]; blocked=[]
    for assignment in allocation["assignments"]:
        task=next((t for t in tasks if t.get("id")==assignment["task_id"]),{})
        if not task.get("route_verified",False): blocked.append({"task_id":assignment["task_id"],"reason":"Route safety has not been verified"})
        else: safe_tasks.append(assignment)
    safety=emit("firefighter_safety",{"safe_assignments":safe_tasks,"blocked_assignments":blocked,"hard_constraint":"Unverified routes cannot be approved by an agent"},"COMPLETED")
    field=emit("field_team_coordination",{"proposed_tasks":[{**a,"task_status":"PROPOSED"} for a in safe_tasks],"task_lifecycle":"PROPOSED_ONLY"})
    comm=emit("communication_intelligence",{"source_status":source_status,"connectivity":"LOCAL_IN_PROCESS","delivery":"NOT_SENT"})
    conflicts=[]
    if blocked: conflicts.append({"type":"SAFETY_ROUTE_UNVERIFIED","task_ids":[x["task_id"] for x in blocked],"resolution":"BLOCKED_PENDING_HUMAN_REVIEW"})
    if allocation["unmet_task_ids"]: conflicts.append({"type":"UNMET_RESOURCE_DEMAND","task_ids":allocation["unmet_task_ids"],"resolution":"VISIBLE_UNRESOLVED"})
    plan={"plan_id":str(uuid4()),"incident_id":incident_id,"version":version,"status":"PROPOSED","approval_status":"PENDING_AUTHORISED_HUMAN","tasks":field["result"]["proposed_tasks"],"unresolved_conflicts":conflicts,"safety_blocked":blocked,"source_status":source_status,"no_dispatch":True}
    commander=emit("incident_commander",{"response_plan":plan,"agent_findings":6,"conflicts":conflicts,"human_decision_required":True})
    # Spec requires seven agents; commander is the final integrator, so it appears last in outputs.
    return {"run_id":run_id,"incident_id":incident_id,"incident_version":version,"plan":plan,"agent_runs":outputs,"events":bus.events,"status":"PROPOSED_REQUIRES_HUMAN_REVIEW","commander_output":commander,"assumptions":["In-process events are not durable across restarts.","Resources and routes must be verified before operational use.","No dispatch or evacuation order is issued."]}
