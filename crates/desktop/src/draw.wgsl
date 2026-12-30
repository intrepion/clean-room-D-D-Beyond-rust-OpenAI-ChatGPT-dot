@group(0) @binding(0) var canvas: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;
struct Out { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> }
@vertex fn vs(@builtin(vertex_index) i:u32)->Out {
 let p=array<vec2<f32>,3>(vec2(-1.0,-1.0),vec2(3.0,-1.0),vec2(-1.0,3.0));
 var o:Out; o.pos=vec4(p[i],0.0,1.0);o.uv=vec2(p[i].x*0.5+0.5,0.5-p[i].y*0.5);return o;
}
@fragment fn fs(o:Out)->@location(0) vec4<f32> {
 let a=textureSample(canvas,nearest,o.uv).r;
 return vec4(mix(vec3(0.018,0.037,0.025),vec3(0.91,0.74,0.47),a),1.0);
}
