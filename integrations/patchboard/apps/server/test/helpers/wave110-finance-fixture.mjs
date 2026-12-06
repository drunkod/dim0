// Synthetic, deterministic Yahoo chart response. Never use as real market data.
export const series=(symbol,range)=>{
  const price=symbol==="AAPL"?(range==="5d"?105.55:101.11):202.22;
  const times=range==="5d"?[1699654400,1699740800,1699827200,1699913600,1700000000]:[1699999700,1700000000];
  const values=range==="5d"?[96.25,110.75,94.50,103.00,price]:[Number((price-1).toFixed(2)),price];
  return {price,times,values};
};
export function controlledFinanceFetch(url,options){
  const u=new URL(url);
  if(u.origin!=="https://query1.finance.yahoo.com"||!u.pathname.startsWith("/v8/finance/chart/")||options?.redirect!=="error")throw Error("Unexpected finance fixture request");
  const symbol=decodeURIComponent(u.pathname.split("/").at(-1)),range=u.searchParams.get("range");
  const intervals={"1d":"5m","5d":"15m"};
  if(!["AAPL","MSFT"].includes(symbol)||!Object.hasOwn(intervals,range)||
    u.searchParams.get("interval")!==intervals[range]||u.searchParams.get("includePrePost")!=="true")throw Error("Unexpected symbol/range/interval");
  if(symbol==="MSFT"&&range==="5d")return Response.json({fixture:"controlled upstream failure"},{status:503});
  const {price,times,values}=series(symbol,range);
  return Response.json({chart:{result:[{meta:{currency:"USD",regularMarketPrice:price,previousClose:values[0],regularMarketTime:times.at(-1)},timestamp:times,indicators:{quote:[{close:values}]}}]}});
}
