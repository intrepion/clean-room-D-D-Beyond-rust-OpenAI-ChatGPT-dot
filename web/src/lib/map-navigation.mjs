// Coordinates are zero-based and footprints are half-open rectangles.
export function tokenAt(tokens,x,y){
 return tokens.find(t=>x>=t.x&&x<t.x+t.size&&y>=t.y&&y<t.y+t.size);
}
// Keep the whole target cell visible when possible. If the viewport is
// narrower than the cell, align its leading edge instead of oscillating.
export function visibleScroll(start,end,current,viewport){
 if(start<current||end-start>viewport)return start;
 if(end>current+viewport)return end-viewport;
 return current;
}
