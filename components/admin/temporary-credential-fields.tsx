"use client";

export type TemporaryCredentialMode = "generated" | "manual";

export function TemporaryCredentialFields({
  mode,
  onModeChange,
  password,
  onPasswordChange,
  confirmation,
  onConfirmationChange,
  labelPrefix = "",
  passwordLabel = "临时密码",
  confirmationLabel = "确认临时密码"
}: {
  mode: TemporaryCredentialMode;
  onModeChange: (mode: TemporaryCredentialMode) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  confirmation: string;
  onConfirmationChange: (value: string) => void;
  labelPrefix?: string;
  passwordLabel?: string;
  confirmationLabel?: string;
}) {
  return <>
    <label>{labelPrefix}临时密码方式
      <select value={mode} onChange={event => onModeChange(event.target.value as TemporaryCredentialMode)}>
        <option value="manual">管理员手工设置</option>
        <option value="generated">系统安全生成（可选）</option>
      </select>
    </label>
    {mode === "manual" ? <>
      <label>{labelPrefix}{passwordLabel}<input type="password" autoComplete="new-password" required minLength={12} maxLength={512} value={password} onChange={event => onPasswordChange(event.target.value)} /></label>
      <label>{labelPrefix}{confirmationLabel}<input type="password" autoComplete="new-password" required minLength={12} maxLength={512} value={confirmation} onChange={event => onConfirmationChange(event.target.value)} /></label>
    </> : null}
  </>;
}
