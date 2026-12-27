// Words on the reading pages. A language without its own set gets the English one.
const vi = {
  site: 'Bản tin sáng', pages: 'Trang', languages: 'Ngôn ngữ', skip: 'Tới nội dung chính', today: 'Mới nhất', past: 'Các ngày trước', pickday: 'Chọn ngày',
  brief: 'Ba điều chính', filter: 'Lọc theo chủ đề', all: 'Tất cả', open: 'Xem tin', back: 'Về danh sách tin', why: 'Vì sao đáng chú ý',
  disagree: 'Các nguồn nói khác nhau', disagreeNote: 'Bản tin không chọn bên nào đúng. Hãy mở bài gốc để xem chi tiết.', oneNote: 'Mới có một nguồn trong bản tin đưa tin này, nên thông tin có thể thay đổi.',
  sources: 'Nguồn', original: 'Đọc bài gốc', aiNote: 'Tiêu đề, tóm tắt và ý chính do AI viết lại từ đoạn giới thiệu của các nguồn trên.', prev: 'Tin trước', next: 'Tin sau',
  footer: 'Tóm tắt do AI viết, có thể sai. Mỗi tin đều dẫn tới bài gốc.', owner: 'Cài đặt của chủ trang',
  shortT: 'Bản tin này ngắn hơn thường lệ', shortB: 'Một số nguồn không trả lời, nên có thể thiếu tin.', lateT: 'Đây chưa phải là bản tin hôm nay', lateB: 'Bản tin hôm nay chưa có trên trang. Dưới đây là bản mới nhất.',
  noneT: 'Chưa có bản tin nào', noneB: 'Bản tin đầu tiên hiện ở đây sau khi pull request tin tức đầu tiên được merge.', gap: 'Không có bản tin', openDay: 'Mở ngày này', noPast: 'Chưa có ngày nào khác.',
  notFound: 'Không tìm thấy trang này', goHome: 'Về bản tin mới nhất', otherLang: 'Bản tin này chỉ có bằng ngôn ngữ khác.',
  mark: { several: 'Nhiều nguồn', one: 'Một nguồn', disagree: 'Nguồn nói khác nhau' },
  stories: (n) => `${n} tin`, meta: (time, n, m) => `Có lúc ${time} · ${n} tin · đọc khoảng ${m} phút`, when: (t) => `Nguồn đăng đến ${t}`,
};
const en = {
  site: 'Morning bulletin', pages: 'Pages', languages: 'Languages', skip: 'Skip to the main content', today: 'Latest', past: 'Past days', pickday: 'Pick a day',
  brief: 'Three main points', filter: 'Filter by topic', all: 'All', open: 'Open story', back: 'Back to stories', why: 'Why it matters',
  disagree: 'The sources disagree', disagreeNote: 'The bulletin doesn’t pick a side. Open the originals for detail.', oneNote: 'Only one of the bulletin’s sources has this so far, so details may change.',
  sources: 'Sources', original: 'Read original', aiNote: 'AI wrote the headline, summary and highlight from the excerpts these sources publish.', prev: 'Previous', next: 'Next',
  footer: 'AI writes these summaries and can be wrong. Every story links to the original.', owner: 'Owner settings',
  shortT: 'This bulletin is shorter than usual', shortB: 'Some sources didn’t answer, so stories may be missing.', lateT: 'This isn’t today’s bulletin', lateB: 'Today’s isn’t on the site yet. This is the latest one.',
  noneT: 'No bulletin yet', noneB: 'The first one shows here after the first news pull request is merged.', gap: 'No bulletin', openDay: 'Open this day', noPast: 'There are no other days yet.',
  notFound: 'This page wasn’t found', goHome: 'Go to the latest bulletin', otherLang: 'This bulletin exists only in another language.',
  mark: { several: 'Several sources', one: 'One source', disagree: 'Sources disagree' },
  stories: (n) => (n === 1 ? '1 story' : `${n} stories`), meta: (time, n, m) => `Ready at ${time} · ${n === 1 ? '1 story' : `${n} stories`} · about ${m} min read`, when: (t) => `Published by sources up to ${t}`,
};
export const words = (lang) => ({ vi, en })[lang.slice(0, 2)] ?? en;
export const uiLang = (lang) => (lang.startsWith('vi') ? 'vi' : 'en');
