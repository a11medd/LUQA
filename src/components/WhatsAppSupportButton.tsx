import { buildSupportWhatsAppUrl } from '../lib/catalog';
import { useStudioLang, type StudioLangCode } from '../studioI18n';

const SUPPORT_COPY: Record<StudioLangCode, { label: string; aria: string; message: string }> = {
  ar: {
    label: 'الدعم الفني عبر واتساب',
    aria: 'تواصل مع الدعم الفني عبر واتساب',
    message: 'مرحباً فريق لُقا، أحتاج مساعدة بخصوص تصميم دعوتي الإلكترونية.',
  },
  en: {
    label: 'WhatsApp Support',
    aria: 'Contact technical support via WhatsApp',
    message: 'Hello LUQA team, I need assistance with my digital invitation.',
  },
  fr: {
    label: 'Support WhatsApp',
    aria: 'Contacter le support technique sur WhatsApp',
    message: 'Bonjour l’équipe LUQA, j’ai besoin d’aide pour mon invitation numérique.',
  },
  de: {
    label: 'WhatsApp-Support',
    aria: 'Technischen Support über WhatsApp kontaktieren',
    message: 'Hallo LUQA-Team, ich benötige Hilfe bei meiner digitalen Einladung.',
  },
  es: {
    label: 'Soporte WhatsApp',
    aria: 'Contactar soporte técnico por WhatsApp',
    message: 'Hola equipo LUQA, necesito ayuda con mi invitación digital.',
  },
  tr: {
    label: 'WhatsApp Destek',
    aria: 'WhatsApp üzerinden teknik destek alın',
    message: 'Merhaba LUQA ekibi, dijital davetiyemle ilgili yardıma ihtiyacım var.',
  },
  it: {
    label: 'Supporto WhatsApp',
    aria: 'Contatta l’assistenza tecnica su WhatsApp',
    message: 'Ciao team LUQA, ho bisogno di assistenza per il mio invito digitale.',
  },
};

/**
 * Fixed WhatsApp support shortcut, shared across all site pages.
 */
export function WhatsAppSupportButton({ className = '' }: { className?: string }) {
  const { studioLang, studioDir } = useStudioLang();
  const copy = SUPPORT_COPY[studioLang] || SUPPORT_COPY.ar;
  const href = buildSupportWhatsAppUrl(copy.message);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      dir={studioDir}
      aria-label={copy.aria}
      title={copy.aria}
      className={`luga-whatsapp-float nasj-pressable inline-flex items-center justify-center rounded-full text-white font-sans shadow-lg hover:brightness-110 transition ${className}`}
      style={{
        backgroundColor: '#168E4E',
        border: '1px solid rgba(255, 255, 255, 0.22)',
        boxShadow: '0 8px 24px -8px rgba(22, 142, 78, 0.7)',
        position: 'fixed',
        insetInlineEnd: 18,
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)',
        zIndex: 180,
        width: 54,
        height: 54,
        padding: 0,
      }}
    >
      <svg
        className="h-6 w-6 shrink-0"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M20.52 3.48A11.82 11.82 0 0 0 12.05 0C5.49 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.59 5.95L0 24l6.33-1.66a11.86 11.86 0 0 0 5.72 1.46h.01c6.55 0 11.89-5.33 11.89-11.89 0-3.17-1.24-6.16-3.43-8.43Zm-8.47 18.31h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.76.98 1-3.66-.24-.38a9.84 9.84 0 0 1-1.51-5.25c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.89 7c0 5.45-4.44 9.89-9.87 9.89Zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
      </svg>
      <span className="sr-only whitespace-nowrap">{copy.label}</span>
    </a>
  );
}
