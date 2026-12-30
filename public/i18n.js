// Thai for the sign-in and setup screens. English lives where it is used and is
// also the lookup key, so text without a translation simply stays in English.

export const thai = {
  // Sign in
  'Password': 'รหัสผ่าน',
  'Sign in': 'เข้าสู่ระบบ',
  'Wrong password.': 'รหัสผ่านไม่ถูกต้อง',
  'Too many attempts. Wait a minute and try again.': 'ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่',
  'Could not reach the server.': 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้',
  'Could not reach the server. Check your connection.': 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองเช็กอินเทอร์เน็ต',
  'Tap refresh to try again.': 'แตะปุ่มรีเฟรชเพื่อลองใหม่',
  'Something went wrong on the server.': 'เซิร์ฟเวอร์มีปัญหา ลองใหม่อีกครั้ง',
  'This player needs a password of at least 10 characters. In the Cloudflare dashboard, open this Worker, then Settings, then Variables and Secrets, and set APP_PASSWORD.':
    'ต้องตั้งรหัสผ่านอย่างน้อย 10 ตัวอักษรก่อน เข้าแดชบอร์ดของ Cloudflare เปิด Worker นี้ ไปที่ Settings แล้วเลือก Variables and Secrets จากนั้นตั้งค่า APP_PASSWORD',

  // Step 1
  'Step 1 of 2': 'ขั้นที่ 1 จาก 2',
  'Get a key from Google': 'รับคีย์จาก Google',
  'Your player needs its own key to open your music. It is free and needs no bank card. This step is easiest on a computer.':
    'เครื่องเล่นต้องมีคีย์ของตัวเองเพื่อเปิดเพลงของคุณ ฟรีและไม่ต้องใช้บัตรธนาคาร ขั้นนี้ทำบนคอมพิวเตอร์จะง่ายที่สุด',
  'Create a project.': 'สร้างโปรเจกต์',
  'Type any name, then press **Create**.': 'ตั้งชื่ออะไรก็ได้ แล้วกด **Create**',
  'Create a project': 'ไปหน้าสร้างโปรเจกต์',
  'Turn on Google Drive.': 'เปิดใช้งาน Google ไดรฟ์',
  'Check that your new project is selected at the top, then press **Enable**.': 'ดูด้านบนว่าเลือกโปรเจกต์ที่เพิ่งสร้างอยู่ แล้วกด **Enable**',
  'Turn on Google Drive': 'ไปหน้าเปิดใช้งาน Google ไดรฟ์',
  'Create a helper account.': 'สร้างบัญชีผู้ช่วย',
  'Google calls it a service account. It can only see what you share with it. Type any name, press **Create and continue**, then **Done**.':
    'Google เรียกว่า service account บัญชีนี้เห็นเฉพาะสิ่งที่คุณแชร์ให้เท่านั้น ตั้งชื่ออะไรก็ได้ กด **Create and continue** แล้วกด **Done**',
  'Create a helper account': 'ไปหน้าสร้างบัญชีผู้ช่วย',
  'Download its key.': 'ดาวน์โหลดคีย์',
  'Click the account you just made, then **Keys**, **Add key**, **Create new key**, **JSON**, **Create**. A file is saved to your downloads.':
    'คลิกบัญชีที่เพิ่งสร้าง แล้วกด **Keys**, **Add key**, **Create new key**, **JSON**, **Create** ตามลำดับ ไฟล์จะถูกบันทึกในโฟลเดอร์ดาวน์โหลด',
  'Choose the key file': 'เลือกไฟล์คีย์',

  // Step 2
  'Step 2 of 2': 'ขั้นที่ 2 จาก 2',
  'Share your music folder': 'แชร์โฟลเดอร์เพลง',
  'Copy this address.': 'คัดลอกอีเมลนี้',
  'It belongs to your helper account.': 'เป็นอีเมลของบัญชีผู้ช่วยของคุณ',
  'Copy': 'คัดลอก',
  'Copied': 'คัดลอกแล้ว',
  'Share the folder.': 'แชร์โฟลเดอร์',
  'In Google Drive, right-click your music folder and choose **Share**. Paste the address, pick **Viewer**, turn off **Notify people**, then press **Share**.':
    'ใน Google ไดรฟ์ คลิกขวาที่โฟลเดอร์เพลงแล้วเลือก **แชร์** วางอีเมลที่คัดลอกมา เลือก **ผู้มีสิทธิ์อ่าน** ยกเลิกการเลือก **แจ้งบุคคลอื่น** แล้วกด **แชร์**',
  'Open Google Drive': 'เปิด Google ไดรฟ์',
  'Come back here.': 'กลับมาที่หน้านี้',
  'Your folder appears below by itself.': 'โฟลเดอร์ของคุณจะขึ้นด้านล่างเอง',
  'Waiting for your folder…': 'กำลังรอโฟลเดอร์ของคุณ…',
  'Tap your music folder to finish.': 'แตะโฟลเดอร์เพลงของคุณเพื่อเสร็จสิ้น',
  'Looking for songs…': 'กำลังค้นหาเพลง…',
  'My folder does not appear': 'โฟลเดอร์ของฉันไม่ขึ้น',
  "It can take a minute after sharing. You can also paste the folder's link here:": 'หลังแชร์อาจต้องรอประมาณหนึ่งนาที หรือวางลิงก์ของโฟลเดอร์ที่นี่ก็ได้',
  'Google Drive folder link': 'ลิงก์โฟลเดอร์ Google ไดรฟ์',
  'Use link': 'ใช้ลิงก์นี้',
  'Use a different Google key': 'ใช้คีย์ Google อื่น',
  'Keep my current folder': 'ใช้โฟลเดอร์เดิมต่อ',

  // Finished
  'Your music is ready': 'เพลงของคุณพร้อมแล้ว',
  'Found {count} songs.': 'พบ {count} เพลง',
  'Found 1 song.': 'พบ 1 เพลง',
  'You can delete the key file from your downloads now.': 'ลบไฟล์คีย์ออกจากโฟลเดอร์ดาวน์โหลดได้เลย',
  "On your phone, open this page's address, sign in, and choose **Add to Home screen** or **Install** from the browser menu.":
    'บนมือถือ ให้เปิดที่อยู่เว็บเดียวกันนี้ เข้าสู่ระบบ แล้วเลือก **ติดตั้งและสร้างทางลัด** หรือ **เพิ่มลงในหน้าจอหลัก** จากเมนูของเบราว์เซอร์',
  'Open my player': 'เปิดเครื่องเล่นเพลง',

  // Problems during setup
  'Could not reach your player. Check your connection.': 'เชื่อมต่อเครื่องเล่นไม่ได้ ลองเช็กอินเทอร์เน็ต',
  'That is not a Google service account key. Choose the .json file that Google downloaded when you created the key.':
    'ไฟล์นี้ไม่ใช่คีย์ของ service account ให้เลือกไฟล์ .json ที่ Google ดาวน์โหลดให้ตอนสร้างคีย์',
  'The Google key is damaged. Create a new one in Google and use that file.': 'คีย์ Google เสียหาย ให้สร้างคีย์ใหม่ใน Google แล้วใช้ไฟล์นั้น',
  'Google did not accept the key. It may have been deleted.': 'Google ไม่ยอมรับคีย์นี้ คีย์อาจถูกลบไปแล้ว',
  'That file is too big to be a Google key.': 'ไฟล์นี้ใหญ่เกินกว่าจะเป็นคีย์ Google',
  'Google Drive is not turned on for your Google project yet.': 'ยังไม่ได้เปิดใช้งาน Google ไดรฟ์ในโปรเจกต์ของคุณ',
  'Google Drive is rate limiting. Try again in a minute.': 'Google ไดรฟ์จำกัดการใช้งานชั่วคราว รอสักครู่แล้วลองใหม่',
  'Not found. Check that it is shared with the service account.': 'ไม่พบโฟลเดอร์ ลองเช็กว่าแชร์ให้บัญชีผู้ช่วยแล้ว',
  'Add your Google key first.': 'เพิ่มคีย์ Google ก่อน',
  'That is not a Google Drive folder link.': 'นี่ไม่ใช่ลิงก์โฟลเดอร์ Google ไดรฟ์',
  'There are no songs in that folder. Add some audio files to it, then try again.': 'โฟลเดอร์นี้ไม่มีเพลง ใส่ไฟล์เพลงลงไปก่อน แล้วลองใหม่',
  'This player is set up with Cloudflare secrets. Change them in the Cloudflare dashboard.': 'เครื่องเล่นนี้ตั้งค่าผ่าน Cloudflare ไว้ ให้แก้ในแดชบอร์ดของ Cloudflare',
};

let language = 'en';
const texts = new Map(); // element -> what it says, so switching language can redraw it

/** Turns page markup into a lookup key: <b>x</b> becomes **x**. */
export const toKey = (html) => html.replace(/<\/?b>/g, '**').replace(/\s+/g, ' ').trim();

export function t(source, values = {}) {
  let text = source;
  if (language === 'th') {
    // Some messages end with a technical detail in brackets, which stays as it is.
    const [, message, detail = ''] = /^(.*?)( \([^()]*\))?$/s.exec(source);
    text = thai[source] ?? (thai[message] ? thai[message] + detail : source);
  }
  return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

function draw(node, { source, values }) {
  // Odd parts sit between ** marks and become bold.
  node.replaceChildren(...t(source, values).split('**').map((part, i) => {
    if (i % 2 === 0) return part;
    const bold = document.createElement('b');
    bold.textContent = part;
    return bold;
  }));
}

/** Shows text that follows the chosen language, now and after a switch. */
export function say(node, source, values) {
  const text = { source, values };
  texts.set(node, text);
  draw(node, text);
}

function use(next) {
  language = next;
  for (const [node, text] of texts) draw(node, text);
  for (const node of document.querySelectorAll('[data-t-label]')) node.setAttribute('aria-label', t(node.dataset.tLabel));
  for (const screen of document.querySelectorAll('.login, .setup')) screen.lang = language;
  for (const button of document.querySelectorAll('.language')) {
    button.textContent = language === 'th' ? 'English' : 'ภาษาไทย';
    button.lang = language === 'th' ? 'en' : 'th';
  }
}

export function startLanguage() {
  for (const node of document.querySelectorAll('[data-t]')) texts.set(node, { source: toKey(node.innerHTML) });
  for (const button of document.querySelectorAll('.language')) {
    button.addEventListener('click', () => {
      use(language === 'th' ? 'en' : 'th');
      try { localStorage.setItem('language', language); } catch { /* storage blocked */ }
    });
  }
  let saved;
  try { saved = localStorage.getItem('language'); } catch { /* storage blocked */ }
  use(saved ?? (navigator.language?.startsWith('th') ? 'th' : 'en'));
}
