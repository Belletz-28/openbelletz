// freestanding wasm32 reference for b3d_rain, with no libc imports.
typedef unsigned int u32;
enum { N = 385, AREA = N*N };
static u32 spawn(u32 k) {
    u32 h = k*374761393u + 17u*668265263u;
    h = (h ^ (h>>13))*1274126177u;
    h ^= h>>16;
    return (u32)((h&65535u)/65536.0f*AREA);
}

void rain(float *h, u32 count) {
    for (u32 k=0; k<count; k++) {
        u32 p = spawn(k);
        float load = 0;
        for (u32 step=0; step<48; step++) {
            if (p<N || p>=AREA-N || p%N==0 || p%N==N-1) break;
            u32 q=p-1;
            if (h[p+1]<h[q]) q=p+1;
            if (h[p-N]<h[q]) q=p-N;
            if (h[p+N]<h[q]) q=p+N;
            float drop=h[p]-h[q];
            if (drop<=0) break;
            float delta=(drop*0.8f-load)*0.36f;
            h[p]-=delta;
            load+=delta;
            h[p+AREA]+=1;
            p=q;
        }
        h[p]+=load;
    }
}
