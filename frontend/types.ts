export type Page = 'Overview'|'Live Command'|'Fire Prediction'|'Fire Simulation'|'Forestverse'|'Risk Assessment'|'Resource Management'|'Multi-Agent Coordination'|'Scenario Comparison'|'Dataset Management'|'Model Training'|'Alerts & Monitoring'|'Afterburn'|'Reports & Analytics'|'System Administration';
export type FireState = 0|1|2|3; // unburned, burning, burned, contained
export type Cell = { state: FireState; fuel: number; moisture: number; risk: number; intensity: number };
export type Incident = { id:string; name:string; region:string; status:'ACTIVE'|'MONITORING'|'CONTAINED'; severity:'CRITICAL'|'HIGH'|'MODERATE'; acres:number; updated:string; source:'SIMULATED' };
