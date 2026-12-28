import { AccountPagePassword } from './AccountPagePassword';
import type { LiveConfig } from '../liveConfig';

type AccountMode = 'login' | 'signup';
interface AccountPageProps { mode: AccountMode; onSwitchMode: (mode: AccountMode) => void; onContinue: () => void; onOpenInvitation: (config: Partial<LiveConfig>) => void; }

export function AccountPagePasswordV2(props: AccountPageProps) {
  return <div className="account-page-wrap relative"><AccountPagePassword {...props} /><button type="button" onClick={props.onContinue} aria-label="العودة للرئيسية" title="العودة للرئيسية" className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[#D9C7B0] bg-[#FFFDF9] text-lg font-bold text-[#182437] shadow-sm transition hover:border-[#C45116] hover:text-[#C45116]">↩</button></div>;
}
