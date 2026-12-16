(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PremultipliedBlur = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };

  function box(input) {
    if (!input || Object.getPrototypeOf(input)!==Object.prototype) throw new Error("input must be a plain object");
    var ks = Reflect.ownKeys(input);
    if (ks.length !== 4 || !["width", "height", "rgba", "radius"].every(function (k) { var d=Object.getOwnPropertyDescriptor(input,k);return d&&d.enumerable&&Object.prototype.hasOwnProperty.call(d,"value"); }))
      throw new Error("input exact keys: width, height, rgba, radius");
    var w = input.width, h = input.height, rgba = input.rgba, radius = input.radius;
    if (!isInt(w) || !isInt(h) || w < 1 || h < 1 || w > 1920 || h > 1920) throw new Error("width/height ints 1..1920");
    if (w * h > 1000000) throw new Error("pixels over 1,000,000");
    if (!(rgba instanceof Uint8ClampedArray) || Object.getPrototypeOf(rgba)!==Uint8ClampedArray.prototype || !(rgba.buffer instanceof ArrayBuffer) || rgba.length !== w * h * 4) throw new Error("rgba must be Uint8ClampedArray of width*height*4");
    if (!isInt(radius) || radius < 0 || radius > 12) throw new Error("radius integer 0..12");
    if (radius === 0) return new Uint8ClampedArray(rgba); // fresh exact copy, transparent RGB preserved

    // Vibe sliding sums, corrected unpremultiplication and removed redundant placeholder pass.
    // Integer RGB*alphaByte and alphaByte sums are exact under all bounded kernel sizes.
    // One Float64 intermediate (32 MiB maximum), rather than two full float images.
    var n=w*h, tmp=new Float64Array(n*4), out=new Uint8ClampedArray(n*4), K=2*radius+1, denom=K*K;
    var x,y,c,s,i0,off,plus,minus;
    function val(offset,channel){return channel===3?rgba[offset+3]:rgba[offset+channel]*rgba[offset+3];}
    for(y=0;y<h;y++)for(c=0;c<4;c++){
      s=0;
      for(x=0;x<=Math.min(radius,w-1);x++)s+=val((y*w+x)*4,c);
      tmp[y*w*4+c]=s;
      for(x=1;x<w;x++){
        if(x+radius<w)s+=val((y*w+x+radius)*4,c);
        if(x-radius-1>=0)s-=val((y*w+x-radius-1)*4,c);
        tmp[(y*w+x)*4+c]=s;
      }
    }
    for(x=0;x<w;x++){
      var sums=[0,0,0,0];
      for(y=0;y<=Math.min(radius,h-1);y++){off=(y*w+x)*4;for(c=0;c<4;c++)sums[c]+=tmp[off+c];}
      for(y=0;y<h;y++){
        if(y>0){
          plus=y+radius;minus=y-radius-1;
          if(plus<h){off=(plus*w+x)*4;for(c=0;c<4;c++)sums[c]+=tmp[off+c];}
          if(minus>=0){off=(minus*w+x)*4;for(c=0;c<4;c++)sums[c]-=tmp[off+c];}
        }
        i0=(y*w+x)*4;var A=sums[3],ab=Math.round(A/denom);
        if(ab>0){out[i0+3]=ab;for(c=0;c<3;c++)out[i0+c]=Math.round(sums[c]/A);}
      }
    }
    return out;
  }

  return { box: box };
});