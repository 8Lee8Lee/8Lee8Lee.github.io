// 문의 양식의 내용을 메일로 바꿔요.
export const CONTACT_EMAIL = 'Hello@GoodMonday.me';

const clean = value => String(value ?? '').trim();
const line = value => clean(value).replace(/\s+/g, ' ');

export function composeMail({role, company, name, phone, email, topics = [], message}) {
  const rows = [['구분', line(role)], ['브랜드/회사', line(company)], ['담당자', line(name)], ['연락처', line(phone)], ['이메일', line(email)], ['관심 서비스', topics.map(line).filter(Boolean).join(', ')]];
  const text = [...rows.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`), '', clean(message).replace(/\r\n?/g, '\n')].join('\n');
  const subject = `[정글메이커 문의] ${line(company)}`;
  return {subject, text, href: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`};
}
