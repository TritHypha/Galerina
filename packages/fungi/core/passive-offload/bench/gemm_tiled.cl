// Galerina Passive Offload — Portable Tiled Local-Memory FP32 GEMM (OpenCL)
// C = A * B for N x N row-major FP32 matrices (N divisible by 16).
#define TILE 16

__kernel void gemm_tiled(
    const int N,
    __global const float* A,
    __global const float* B,
    __global float* C
) {
    const int row = get_global_id(1);
    const int col = get_global_id(0);
    const int lr  = get_local_id(1);
    const int lc  = get_local_id(0);

    __local float As[TILE][TILE];
    __local float Bs[TILE][TILE];

    float acc = 0.0f;
    const int numTiles = N / TILE;

    for (int t = 0; t < numTiles; ++t) {
        const int tiledCol = t * TILE + lc;
        const int tiledRow = t * TILE + lr;
        As[lr][lc] = A[row * N + tiledCol];
        Bs[lr][lc] = B[tiledRow * N + col];
        barrier(CLK_LOCAL_MEM_FENCE);

        #pragma unroll
        for (int k = 0; k < TILE; ++k) {
            acc = fma(As[lr][k], Bs[k][lc], acc);
        }
        barrier(CLK_LOCAL_MEM_FENCE);
    }

    C[row * N + col] = acc;
}
