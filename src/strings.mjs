// Words on the reading pages. A language without its own set gets the English one.
const vi = {
  site: 'Bản tin sáng', pages: 'Trang', languages: 'Ngôn ngữ', skip: 'Tới nội dung chính', today: 'Mới nhất', past: 'Các ngày trước', pickday: 'Chọn ngày',
  brief: 'Ba điều chính', filter: 'Lọc theo chủ đề', all: 'Tất cả', open: 'Đọc tin', back: 'Về danh sách tin', why: 'Vì sao đáng chú ý',
  disagree: 'Các nguồn nói khác nhau', disagreeNote: 'Bản tin không chọn bên nào đúng. Hãy mở bài gốc để xem chi tiết.', oneNote: 'Mới có một nguồn trong bản tin đưa tin này, nên thông tin có thể thay đổi.',
  sources: 'Bài gốc', original: 'Đọc bài gốc', by: (a) => `Tác giả: ${a}`, more: (n) => `và ${n} bài khác`,
  aiNote: 'AI viết tin này bằng lời của mình từ đoạn giới thiệu của bài gốc.', aiFull: 'AI đọc bài gốc rồi viết lại nội dung chính bằng tiếng Việt, ngắn hơn bản gốc.', shortNote: 'Tin này ngắn vì chỉ dùng được đoạn giới thiệu của bài gốc. Hãy mở bài gốc để đọc đầy đủ.',
  prev: 'Tin trước', next: 'Tin sau',
  footer: 'Tin do AI viết lại, có thể sai. Mỗi tin đều dẫn tới bài gốc.', owner: 'Cài đặt của chủ trang',
  shortT: 'Bản tin này ngắn hơn thường lệ', shortB: 'Một số nguồn không trả lời, nên có thể thiếu tin.', lateT: 'Đây chưa phải là bản tin hôm nay', lateB: 'Bản tin hôm nay chưa có trên trang. Dưới đây là bản mới nhất.',
  noneT: 'Chưa có bản tin nào', noneB: 'Bản tin đầu tiên hiện ở đây sau khi pull request tin tức đầu tiên được merge.', gap: 'Không có bản tin', later: 'Chưa tới ngày này', openDay: 'Mở ngày này', noPast: 'Chưa có ngày nào khác.',
  notFound: 'Không tìm thấy trang này', goHome: 'Về bản tin mới nhất', otherLang: 'Bản tin này chỉ có bằng ngôn ngữ khác.',
  mark: { several: 'Nhiều nguồn', one: 'Một nguồn', disagree: 'Nguồn nói khác nhau' },
  stories: (n) => `${n} tin`, meta: (time, n, m) => `Có lúc ${time} · ${n} tin · đọc khoảng ${m} phút`, when: (t) => `Nguồn đăng đến ${t}`,
};
const en = {
  site: 'Morning bulletin', pages: 'Pages', languages: 'Languages', skip: 'Skip to the main content', today: 'Latest', past: 'Past days', pickday: 'Pick a day',
  brief: 'Three main points', filter: 'Filter by topic', all: 'All', open: 'Read story', back: 'Back to stories', why: 'Why it matters',
  disagree: 'The sources disagree', disagreeNote: 'The bulletin doesn’t pick a side. Open the originals for detail.', oneNote: 'Only one of the bulletin’s sources has this so far, so details may change.',
  sources: 'Original article', original: 'Read original', by: (a) => `By ${a}`, more: (n) => `and ${n} more`,
  aiNote: 'AI wrote this in its own words from the summary the source publishes.', aiFull: 'AI read the original article and retold its main content, shorter than the original.', shortNote: 'This story is short because only the original’s summary could be used. Open the original to read all of it.',
  prev: 'Previous', next: 'Next',
  footer: 'AI writes these stories and can be wrong. Every story links to the original.', owner: 'Owner settings',
  shortT: 'This bulletin is shorter than usual', shortB: 'Some sources didn’t answer, so stories may be missing.', lateT: 'This isn’t today’s bulletin', lateB: 'Today’s isn’t on the site yet. This is the latest one.',
  noneT: 'No bulletin yet', noneB: 'The first one shows here after the first news pull request is merged.', gap: 'No bulletin', later: 'Not yet', openDay: 'Open this day', noPast: 'There are no other days yet.',
  notFound: 'This page wasn’t found', goHome: 'Go to the latest bulletin', otherLang: 'This bulletin exists only in another language.',
  mark: { several: 'Several sources', one: 'One source', disagree: 'Sources disagree' },
  stories: (n) => (n === 1 ? '1 story' : `${n} stories`), meta: (time, n, m) => `Ready at ${time} · ${n === 1 ? '1 story' : `${n} stories`} · about ${m} min read`, when: (t) => `Published by sources up to ${t}`,
};
export const words = (lang) => ({ vi, en })[lang.slice(0, 2)] ?? en;
export const uiLang = (lang) => (lang.startsWith('vi') ? 'vi' : 'en');
