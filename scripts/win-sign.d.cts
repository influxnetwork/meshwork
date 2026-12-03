export interface WindowsSigningSettings {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  endpoint: string;
  account: string;
  profile: string;
  publisher?: string;
}

export function signingSettings(env?: Record<string, string | undefined>): WindowsSigningSettings | undefined;
export function jsignArgs(settings: WindowsSigningSettings, file: string, details?: { name?: string; site?: string }): string[];
export function isSigned(file: string): boolean;
