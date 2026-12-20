import ctypes
import hashlib
import json
import sys
import time
from pathlib import Path

cl = ctypes.WinDLL("OpenCL.dll")

c_void_p = ctypes.c_void_p
c_size_t = ctypes.c_size_t
c_uint = ctypes.c_uint
c_int = ctypes.c_int
c_ulonglong = ctypes.c_ulonglong
c_char_p = ctypes.c_char_p
c_float = ctypes.c_float

CL_DEVICE_TYPE_GPU = 1 << 2
CL_DEVICE_NAME = 0x102B
CL_MEM_READ_ONLY = 1 << 2
CL_MEM_WRITE_ONLY = 1 << 1
CL_TRUE = 1

# Function signatures
cl.clGetPlatformIDs.argtypes = [c_uint, ctypes.POINTER(c_void_p), ctypes.POINTER(c_uint)]
cl.clGetPlatformIDs.restype = c_int
cl.clGetDeviceIDs.argtypes = [c_void_p, c_ulonglong, c_uint, ctypes.POINTER(c_void_p), ctypes.POINTER(c_uint)]
cl.clGetDeviceIDs.restype = c_int
cl.clGetDeviceInfo.argtypes = [c_void_p, c_uint, c_size_t, c_void_p, ctypes.POINTER(c_size_t)]
cl.clGetDeviceInfo.restype = c_int
cl.clCreateContext.argtypes = [c_void_p, c_uint, ctypes.POINTER(c_void_p), c_void_p, c_void_p, ctypes.POINTER(c_int)]
cl.clCreateContext.restype = c_void_p
cl.clCreateCommandQueue.argtypes = [c_void_p, c_void_p, c_ulonglong, ctypes.POINTER(c_int)]
cl.clCreateCommandQueue.restype = c_void_p
cl.clCreateProgramWithSource.argtypes = [c_void_p, c_uint, ctypes.POINTER(c_char_p), ctypes.POINTER(c_size_t), ctypes.POINTER(c_int)]
cl.clCreateProgramWithSource.restype = c_void_p
cl.clBuildProgram.argtypes = [c_void_p, c_uint, ctypes.POINTER(c_void_p), c_char_p, c_void_p, c_void_p]
cl.clBuildProgram.restype = c_int
cl.clCreateKernel.argtypes = [c_void_p, c_char_p, ctypes.POINTER(c_int)]
cl.clCreateKernel.restype = c_void_p
cl.clCreateBuffer.argtypes = [c_void_p, c_ulonglong, c_size_t, c_void_p, ctypes.POINTER(c_int)]
cl.clCreateBuffer.restype = c_void_p
cl.clEnqueueWriteBuffer.argtypes = [c_void_p, c_void_p, c_uint, c_size_t, c_size_t, c_void_p, c_uint, c_void_p, c_void_p]
cl.clEnqueueWriteBuffer.restype = c_int
cl.clEnqueueReadBuffer.argtypes = [c_void_p, c_void_p, c_uint, c_size_t, c_size_t, c_void_p, c_uint, c_void_p, c_void_p]
cl.clEnqueueReadBuffer.restype = c_int
cl.clSetKernelArg.argtypes = [c_void_p, c_uint, c_size_t, c_void_p]
cl.clSetKernelArg.restype = c_int
cl.clEnqueueNDRangeKernel.argtypes = [c_void_p, c_void_p, c_uint, c_void_p, ctypes.POINTER(c_size_t), ctypes.POINTER(c_size_t), c_uint, c_void_p, c_void_p]
cl.clEnqueueNDRangeKernel.restype = c_int
cl.clFinish.argtypes = [c_void_p]
cl.clFinish.restype = c_int
cl.clReleaseMemObject.argtypes = [c_void_p]
cl.clReleaseKernel.argtypes = [c_void_p]
cl.clReleaseProgram.argtypes = [c_void_p]
cl.clReleaseCommandQueue.argtypes = [c_void_p]
cl.clReleaseContext.argtypes = [c_void_p]


def check(err, msg):
    if err != 0:
        raise RuntimeError(f"OpenCL error {err} in {msg}")


def fill_matrix(n, seed):
    # Deterministic float32 matrix values in [-0.5, 0.5] matching JS generator exactly
    arr = (c_float * (n * n))()
    x = seed & 0xFFFFFFFF
    for i in range(n * n):
        x = (1664525 * x + 1013904223) & 0xFFFFFFFF
        # Keep values small and exact in float32
        arr[i] = ((x >> 16) & 0xFF) / 256.0 - 0.5
    return arr


def main():
    n = int(sys.argv[1])
    iters = int(sys.argv[2])
    kernel_path = Path(sys.argv[3])
    expected_sha256 = sys.argv[4].lower()

    kernel_bytes = kernel_path.read_bytes()
    actual_sha256 = hashlib.sha256(kernel_bytes).hexdigest().lower()
    if actual_sha256 != expected_sha256:
        raise RuntimeError(f"Kernel SHA-256 mismatch: expected {expected_sha256}, got {actual_sha256}")

    num_platforms = c_uint(0)
    check(cl.clGetPlatformIDs(0, None, ctypes.byref(num_platforms)), "clGetPlatformIDs count")
    platforms = (c_void_p * num_platforms.value)()
    check(cl.clGetPlatformIDs(num_platforms.value, platforms, None), "clGetPlatformIDs")

    device = c_void_p(None)
    for i in range(num_platforms.value):
        num_dev = c_uint(0)
        err = cl.clGetDeviceIDs(platforms[i], CL_DEVICE_TYPE_GPU, 0, None, ctypes.byref(num_dev))
        if err == 0 and num_dev.value > 0:
            devs = (c_void_p * num_dev.value)()
            check(cl.clGetDeviceIDs(platforms[i], CL_DEVICE_TYPE_GPU, num_dev.value, devs, None), "clGetDeviceIDs")
            device = c_void_p(devs[0])
            break
    if not device.value:
        raise RuntimeError("No OpenCL GPU device found")

    name_buf = ctypes.create_string_buffer(256)
    check(cl.clGetDeviceInfo(device, CL_DEVICE_NAME, 256, name_buf, None), "clGetDeviceInfo")
    device_name = name_buf.value.decode("utf-8", errors="replace").strip()

    err = c_int(0)
    ctx = cl.clCreateContext(None, 1, ctypes.byref(device), None, None, ctypes.byref(err))
    check(err.value, "clCreateContext")
    queue = cl.clCreateCommandQueue(ctx, device, 0, ctypes.byref(err))
    check(err.value, "clCreateCommandQueue")

    src_ptr = c_char_p(kernel_bytes)
    src_len = c_size_t(len(kernel_bytes))
    prog = cl.clCreateProgramWithSource(ctx, 1, ctypes.byref(src_ptr), ctypes.byref(src_len), ctypes.byref(err))
    check(err.value, "clCreateProgramWithSource")
    check(cl.clBuildProgram(prog, 1, ctypes.byref(device), b"-cl-mad-enable", None, None), "clBuildProgram")
    kernel = cl.clCreateKernel(prog, b"gemm_tiled", ctypes.byref(err))
    check(err.value, "clCreateKernel")

    nbytes = n * n * ctypes.sizeof(c_float)
    A = fill_matrix(n, 0x12345678)
    B = fill_matrix(n, 0x9ABCDEF0)
    C = (c_float * (n * n))()

    bufA = cl.clCreateBuffer(ctx, CL_MEM_READ_ONLY, nbytes, None, ctypes.byref(err))
    check(err.value, "clCreateBuffer A")
    bufB = cl.clCreateBuffer(ctx, CL_MEM_READ_ONLY, nbytes, None, ctypes.byref(err))
    check(err.value, "clCreateBuffer B")
    bufC = cl.clCreateBuffer(ctx, CL_MEM_WRITE_ONLY, nbytes, None, ctypes.byref(err))
    check(err.value, "clCreateBuffer C")

    n_arg = c_int(n)
    check(cl.clSetKernelArg(kernel, 0, ctypes.sizeof(c_int), ctypes.byref(n_arg)), "arg0")
    check(cl.clSetKernelArg(kernel, 1, ctypes.sizeof(c_void_p), ctypes.byref(c_void_p(bufA))), "arg1")
    check(cl.clSetKernelArg(kernel, 2, ctypes.sizeof(c_void_p), ctypes.byref(c_void_p(bufB))), "arg2")
    check(cl.clSetKernelArg(kernel, 3, ctypes.sizeof(c_void_p), ctypes.byref(c_void_p(bufC))), "arg3")

    global_sz = (c_size_t * 2)(n, n)
    local_sz = (c_size_t * 2)(16, 16)

    # Warmup (1 iteration, full copy + kernel + readback)
    check(cl.clEnqueueWriteBuffer(queue, bufA, CL_TRUE, 0, nbytes, A, 0, None, None), "warmup write A")
    check(cl.clEnqueueWriteBuffer(queue, bufB, CL_TRUE, 0, nbytes, B, 0, None, None), "warmup write B")
    check(cl.clEnqueueNDRangeKernel(queue, kernel, 2, None, global_sz, local_sz, 0, None, None), "warmup kernel")
    check(cl.clFinish(queue), "warmup finish")
    check(cl.clEnqueueReadBuffer(queue, bufC, CL_TRUE, 0, nbytes, C, 0, None, None), "warmup read C")

    # Timed kernel-only iterations (resident in VRAM)
    t0 = time.perf_counter()
    for _ in range(iters):
        check(cl.clEnqueueNDRangeKernel(queue, kernel, 2, None, global_sz, local_sz, 0, None, None), "kernel")
    check(cl.clFinish(queue), "finish kernel")
    kernel_ms = ((time.perf_counter() - t0) * 1000.0) / iters

    # Timed full end-to-end iterations (H2D copy + kernel + D2H copy)
    t1 = time.perf_counter()
    for _ in range(iters):
        check(cl.clEnqueueWriteBuffer(queue, bufA, CL_TRUE, 0, nbytes, A, 0, None, None), "write A")
        check(cl.clEnqueueWriteBuffer(queue, bufB, CL_TRUE, 0, nbytes, B, 0, None, None), "write B")
        check(cl.clEnqueueNDRangeKernel(queue, kernel, 2, None, global_sz, local_sz, 0, None, None), "kernel e2e")
        check(cl.clFinish(queue), "finish e2e")
        check(cl.clEnqueueReadBuffer(queue, bufC, CL_TRUE, 0, nbytes, C, 0, None, None), "read C")
    e2e_ms = ((time.perf_counter() - t1) * 1000.0) / iters

    # 64 deterministic spot-check coordinates for independent CPU verification
    spots = []
    sx = 0x55AA1234
    for _ in range(64):
        sx = (1664525 * sx + 1013904223) & 0xFFFFFFFF
        r = (sx >> 16) % n
        sx = (1664525 * sx + 1013904223) & 0xFFFFFFFF
        c = (sx >> 16) % n
        spots.append({"r": r, "c": c, "gpuVal": float(C[r * n + c])})

    cl.clReleaseMemObject(bufA)
    cl.clReleaseMemObject(bufB)
    cl.clReleaseMemObject(bufC)
    cl.clReleaseKernel(kernel)
    cl.clReleaseProgram(prog)
    cl.clReleaseCommandQueue(queue)
    cl.clReleaseContext(ctx)

    print(json.dumps({
        "n": n,
        "iters": iters,
        "deviceName": device_name,
        "kernelSha256": actual_sha256,
        "kernelMs": kernel_ms,
        "e2eMs": e2e_ms,
        "pcieMs": max(0.0, e2e_ms - kernel_ms),
        "spots": spots,
    }))


if __name__ == "__main__":
    main()
