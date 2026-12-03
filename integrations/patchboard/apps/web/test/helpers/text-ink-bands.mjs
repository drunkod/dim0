/** Merge raster row runs separated by at most the requested CSS-pixel gap. */
export function groupInkBands(bands,rasterHeight,cssHeight){
  const grouped=[];
  for(const [start,end] of bands){
    const previous=grouped.at(-1);
    const gap=previous?(start-previous[1]-1)*cssHeight/rasterHeight:Infinity;
    if(previous&&gap<=3)previous[1]=end;
    else grouped.push([start,end]);
  }
  return grouped;
}

/** Compare grouped line centers and edges after mapping both rasters to CSS space. */
export function compareInkBands(canvasBands,canvasHeight,exportBands,exportHeight,cssHeight){
  const canvas=groupInkBands(canvasBands,canvasHeight,cssHeight);
  const exported=groupInkBands(exportBands,exportHeight,cssHeight);
  const lines=canvas.map(([top,bottom],index)=>{
    const [exportTop,exportBottom]=exported[index]??[NaN,NaN];
    const canvasCenter=(top+bottom)/2*cssHeight/canvasHeight;
    const exportCenter=(exportTop+exportBottom)/2*cssHeight/exportHeight;
    return {canvasCenter,exportCenter,centerDelta:Math.abs(canvasCenter-exportCenter),
      topDelta:Math.abs(top*cssHeight/canvasHeight-exportTop*cssHeight/exportHeight),
      bottomDelta:Math.abs((bottom+1)*cssHeight/canvasHeight-(exportBottom+1)*cssHeight/exportHeight)};
  });
  return {canvas,exported,lines,valid:canvas.length===5&&exported.length===5&&lines.length===5&&
    lines.every(line=>line.centerDelta<=3&&line.topDelta<=4&&line.bottomDelta<=4)};
}
