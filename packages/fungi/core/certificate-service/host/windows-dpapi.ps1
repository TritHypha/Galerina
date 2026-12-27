$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Security
  $inputText = [Console]::In.ReadToEnd()
  $request = $inputText | ConvertFrom-Json
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $dir = [string]$request.directory

  if ($request.operation -eq 'init') {
    if (Test-Path -LiteralPath $dir) { throw 'exists' }
    $security = New-Object System.Security.AccessControl.DirectorySecurity
    $security.SetOwner($user)
    $security.SetAccessRuleProtection($true, $false)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($user, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $security.AddAccessRule($rule)
    [void][System.IO.Directory]::CreateDirectory($dir, $security)
  }

  function Assert-Protected([string]$target, [bool]$directory) {
    $item = Get-Item -LiteralPath $target -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'linked path' }
    if ([bool]$item.PSIsContainer -ne $directory) { throw 'wrong type' }
    $acl = Get-Acl -LiteralPath $target
    $owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    if ($owner -ne $user.Value) { throw 'wrong owner' }
    foreach ($ace in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
      if ($ace.AccessControlType -eq 'Allow' -and $ace.IdentityReference.Value -ne $user.Value) {
        throw 'unprotected access'
      }
    }
  }

  Assert-Protected $dir $true
  if ($request.file) {
    $file = [string]$request.file
    if (Test-Path -LiteralPath $file) { Assert-Protected $file $false }
  }

  if ($request.operation -eq 'protect' -or $request.operation -eq 'unprotect') {
    $data = [Convert]::FromBase64String([string]$request.data)
    $entropy = [Convert]::FromBase64String([string]$request.entropy)
    try {
      if ($request.operation -eq 'protect') {
        $result = [Security.Cryptography.ProtectedData]::Protect($data, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
      } else {
        $result = [Security.Cryptography.ProtectedData]::Unprotect($data, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
      }
      [Console]::Out.Write([Convert]::ToBase64String($result))
      [Array]::Clear($result, 0, $result.Length)
    } finally {
      [Array]::Clear($data, 0, $data.Length)
    }
  } elseif ($request.operation -eq 'init' -or $request.operation -eq 'check') {
    [Console]::Out.Write('OK')
  } else {
    throw 'unknown operation'
  }
} catch {
  [Console]::Error.Write('Windows protected storage refused the operation')
  exit 1
}
