// Input lanes have already been widened exactly. One output per item,
// except for softmax and reduction which assign a whole row to one item.
#pragma OPENCL FP_CONTRACT OFF

#if USE_INT8
typedef int lane_t;
#else
typedef float lane_t;
#endif

__kernel void tensor(__global const lane_t *a, __global const lane_t *b,
                     __global lane_t *out, uint op, uint n, uint k, lane_t scale) {
    const uint i = get_global_id(0);
    switch (op) {
    case 1: { // matmul
        const uint row = (i / n) * k;
        const uint col = i % n;
        lane_t sum = 0;
        for (uint j = 0; j < k; ++j)
            sum += a[row + j] * b[j * n + col];
        out[i] = sum;
        break;
    }
    case 2: out[i] = a[i] + b[i]; break;
    case 3: out[i] = a[i] * scale; break;
    case 4: out[i] = a[i] > 0 ? a[i] : 0; break;
#if !USE_INT8
    case 5: { // softmax
        const uint row = i * n;
        float high = a[row];
        for (uint j = 1; j < n; ++j)
            high = fmax(high, a[row + j]);
        float sum = 0;
        for (uint j = 0; j < n; ++j) {
            const float term = exp(a[row + j] - high);
            out[row + j] = term;
            sum += term;
        }
        for (uint j = 0; j < n; ++j)
            out[row + j] /= sum;
        break;
    }
#endif
    case 6: { // reduce
        lane_t sum = 0;
        for (uint j = 0; j < n; ++j)
            sum += a[i * n + j];
        out[i] = sum;
        break;
    }
    }
}
