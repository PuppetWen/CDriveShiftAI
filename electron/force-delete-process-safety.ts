export const nonTerminableProcessNames = [
  "system", "registry", "smss.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe",
  "winlogon.exe", "dwm.exe", "explorer.exe", "svchost.exe", "msmpeng.exe", "nissrv.exe",
  "mssense.exe", "mpdefendercoreservice.exe", "securityhealthservice.exe", "securityhealthsystray.exe",
  "smartscreen.exe"
] as const;

export const nonTerminablePowerShellNames = nonTerminableProcessNames.map((name) => `'${name}'`).join(",");

export const processTerminationSafetyMembers = String.raw`
  const int ProcessProtectionLevelInfo = 7;
  const uint ProtectionLevelNone = 0xFFFFFFFE;
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool IsProcessCritical(IntPtr process, out bool critical);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessInformation(IntPtr process, int informationClass, out uint information, uint size);

  public static bool CanTerminate(IntPtr process) {
    bool critical;
    uint protection;
    return IsProcessCritical(process, out critical) && !critical &&
      GetProcessInformation(process, ProcessProtectionLevelInfo, out protection, sizeof(uint)) && protection == ProtectionLevelNone;
  }
`;
