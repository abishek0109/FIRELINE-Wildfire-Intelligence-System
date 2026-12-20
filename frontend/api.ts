export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

export async function apiJson<T>(path:string, init?:RequestInit):Promise<T>{
  const response=await fetch(`${API_BASE}${path}`,init);
  if(!response.ok){let detail=`API returned ${response.status}`;try{const body=await response.json();detail=body.detail||detail}catch{/* retain status fallback */}throw new Error(detail)}
  return response.json() as Promise<T>;
}
