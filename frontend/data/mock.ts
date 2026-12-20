import type { Incident } from '../types';
export const incidents:Incident[]=[
 {id:'INC-0264',name:'Avalanche Ridge',region:'Ooty · Nilgiris',status:'ACTIVE',severity:'CRITICAL',acres:128,updated:'2 min ago',source:'SIMULATED'},
 {id:'INC-0261',name:'Pine Hollow',region:'Coonoor · Nilgiris',status:'MONITORING',severity:'HIGH',acres:46,updated:'18 min ago',source:'SIMULATED'},
 {id:'INC-0258',name:'West Range',region:'Kotagiri · Nilgiris',status:'CONTAINED',severity:'MODERATE',acres:19,updated:'1 hr ago',source:'SIMULATED'}
];
export const resources=[{name:'Bravo-2',type:'Engine crew',status:'DEPLOYED',location:'Avalanche Ridge',capacity:'4 crew'},{name:'Water 04',type:'Tanker',status:'AVAILABLE',location:'Ooty base',capacity:'3,000 L'},{name:'Alpha-1',type:'Hand crew',status:'AVAILABLE',location:'Coonoor base',capacity:'6 crew'},{name:'Air 02',type:'Aerial support',status:'STANDBY',location:'Ooty helipad',capacity:'1,800 L'}];
