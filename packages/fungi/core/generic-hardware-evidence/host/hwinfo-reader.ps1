$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Threading;
using System.Runtime.InteropServices;

public static class GalerinaGenericHwinfo {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern IntPtr OpenFileMappingW(uint access, bool inherit, string name);
 [DllImport("kernel32.dll", SetLastError=true)]
 static extern IntPtr MapViewOfFile(IntPtr h, uint access, uint hi, uint lo, UIntPtr bytes);
 [DllImport("kernel32.dll")] static extern bool UnmapViewOfFile(IntPtr p);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

 static byte[] Copy(IntPtr h, int n) {
   if (n < 44 || n > 4194304) throw new Exception("invalid size");
   IntPtr p = MapViewOfFile(h, 4, 0, 0, new UIntPtr((uint)n));
   if (p == IntPtr.Zero) throw new Exception("map failed");
   try {
     byte[] b = new byte[n];
     Marshal.Copy(p, b, 0, n);
     return b;
   } finally { UnmapViewOfFile(p); }
 }

 public static byte[] Read() {
   Mutex mutex = null;
   bool locked = false;
   IntPtr h = IntPtr.Zero;
   try {
     try { mutex = Mutex.OpenExisting(@"Global\HWiNFO_SM2_MUTEX"); }
     catch (WaitHandleCannotBeOpenedException) { mutex = null; }
     if (mutex != null) {
       try { locked = mutex.WaitOne(100); }
       catch (AbandonedMutexException) {
         locked = true;
         throw new Exception("abandoned mutex");
       }
       if (!locked) throw new Exception("busy");
     }
     // FILE_MAP_READ only. Never create or write to the mapping.
     h = OpenFileMappingW(4, false, @"Global\HWiNFO_SENS_SM2");
     if (h == IntPtr.Zero) throw new Exception("unavailable");
     byte[] a = Copy(h, 44);
     if (BitConverter.ToUInt32(a, 0) != 0x53695748 || BitConverter.ToUInt32(a, 4) != 2)
       throw new Exception("inactive");
     long so=BitConverter.ToUInt32(a,20), ss=BitConverter.ToUInt32(a,24), sn=BitConverter.ToUInt32(a,28);
     long ro=BitConverter.ToUInt32(a,32), rs=BitConverter.ToUInt32(a,36), rn=BitConverter.ToUInt32(a,40);
     if (so<44 || ss<264 || ss>2048 || sn<1 || sn>1024 ||
         ro<44 || rs<292 || rs>2048 || rn<1 || rn>4096) throw new Exception("invalid sections");
     long end=Math.Max(so+ss*sn, ro+rs*rn);
     if (end > 4194304) throw new Exception("too large");
     byte[] first=Copy(h,(int)end);
     byte[] second=Copy(h,(int)end);
     for (int i=0;i<44;i++) if(first[i]!=a[i]) throw new Exception("changed");
     for (int i=0;i<first.Length;i++) if(first[i]!=second[i]) throw new Exception("changed");
     return first;
   } finally {
     if (h != IntPtr.Zero) CloseHandle(h);
     if (locked) mutex.ReleaseMutex();
     if (mutex != null) mutex.Dispose();
   }
 }
}
'@
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($null -ne ($request = [Console]::In.ReadLine())) {
  if ($request -notmatch '^[0-9]{1,10}$') { break }
  try {
    $bytes = [GalerinaGenericHwinfo]::Read()
    [Console]::Out.WriteLine($request + ' OK ' + [Convert]::ToBase64String($bytes))
  } catch {
    [Console]::Out.WriteLine($request + ' ERR')
  }
  [Console]::Out.Flush()
}
