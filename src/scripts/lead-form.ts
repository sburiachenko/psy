/**
 * Форма заявки: валідація + відправка.
 *
 * Куди надсилати — задається змінною PUBLIC_LEAD_ENDPOINT у .env
 * (наприклад, Formspree, Make/Zapier webhook або власна функція з Telegram-ботом).
 * Endpoint отримує POST з JSON { name, contact, format, request }.
 * Якщо змінна не задана (локальна розробка) — заявка лише логується в консоль.
 */
const ENDPOINT = import.meta.env.PUBLIC_LEAD_ENDPOINT as string | undefined;

const MSG = {
  invalid: "Заповніть ім'я, контакт і підтвердіть кодекс простору.",
  sending: 'Надсилаємо…',
  ok: 'Дякуємо. Майстер напише вам протягом доби.',
  fail: 'Не вдалося надіслати. Спробуйте ще раз або напишіть нам у Telegram.',
};

export function initLeadForm(form: HTMLFormElement) {
  const msg = form.querySelector<HTMLElement>('.form-msg');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const say = (text: string, isError = false) => {
    if (!msg) return;
    msg.style.color = isError ? 'var(--accent)' : '';
    msg.textContent = text;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    let ok = true;
    form.querySelectorAll<HTMLInputElement>('[required]').forEach((f) => {
      const bad = f.type === 'checkbox' ? !f.checked : !f.value.trim();
      f.classList.toggle('invalid', bad);
      if (bad) ok = false;
    });
    if (!ok) return say(MSG.invalid, true);

    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') ?? '').trim(),
      contact: String(data.get('contact') ?? '').trim(),
      format: String(data.get('format') ?? ''),
      request: String(data.get('request') ?? '').trim(),
    };

    if (!ENDPOINT) {
      console.info('[lead-form] PUBLIC_LEAD_ENDPOINT не задано, заявку не надіслано:', payload);
      say(MSG.ok);
      form.reset();
      return;
    }

    say(MSG.sending);
    if (button) button.disabled = true;
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      say(MSG.ok);
      form.reset();
    } catch (err) {
      console.error('[lead-form]', err);
      say(MSG.fail, true);
    } finally {
      if (button) button.disabled = false;
    }
  });
}
