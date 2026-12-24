import {composeMail} from './contact-core.js';

const form = document.getElementById('ask');
const done = form.querySelector('.ask-done');
const copy = form.querySelector('.ask-copy');

function read() {
  const data = new FormData(form);
  return composeMail({...Object.fromEntries(data), topics: data.getAll('topic')});
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const link = document.createElement('a');
  link.href = read().href;
  link.click();
  done.hidden = false;
});

copy.addEventListener('click', async () => {
  const {subject, text} = read();
  try {
    await navigator.clipboard.writeText(`${subject}\n\n${text}`);
    copy.textContent = '복사했어요';
  } catch {
    copy.textContent = '복사하지 못했어요. 직접 메일을 써 주세요';
  }
  setTimeout(() => { copy.textContent = '내용 복사'; }, 2500);
});
