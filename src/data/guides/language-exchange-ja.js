// The Japanese words on the language exchange guide (/ja/language-exchange/).
// Written for the Japanese reader, not translated from the English page. What
// people type (Google suggestions, 31.12.26): ダナン 一人旅, ダナン 長期滞在,
// ダナン 移住, ダナン ノマド, ダナン 英語, ダナン ベトナム語, ダナン バー;
// ダナン 言語交換 itself is rare, so the page answers the first ones too.
// Nobody should read this page and expect a Japanese event: the page says
// which languages are spoken, and the 日本語の会 answer is made from the rows.
//
// Same shape as language-exchange-ko.js; language-exchange-copy.js picks one.
// Drafted by Claude 31.12.26; not yet read by a native speaker.

const WD = { Monday: '月曜', Tuesday: '火曜', Wednesday: '水曜', Thursday: '木曜', Friday: '金曜', Saturday: '土曜', Sunday: '日曜' };

const SHORT = {
  'ta-tay-vietnamese-foreigner-social': 'TA + TÂY（ベトナム人と外国人の交流会）',
  'vietnam-talk-culture-language': 'Vietnam Talk（日常ベトナム語）',
  'speak-easy-english-club': 'Speak-Easy English Club（英会話）',
  'coffee-conversation': 'Coffee + Conversation（英語でおしゃべり）',
};

const cadence = (row) => {
  const wd = WD[row.weekday] || row.weekday;
  if (row.cadence === 'weekly') return `毎週${wd}`;
  if (row.cadence === 'fortnightly') return `隔週${wd}`;
  return wd;
};
const time = (row) => (row.end ? `${row.start}〜${row.end}` : `${row.start}から`);
const when = (row) => `${cadence(row)} ${time(row)}`;

const find = (rows, slug) => rows.find((r) => r.slug === slug);
const named = (r) => `${r.name.JA}（${when(r)}）`;
const donationNames = (rows) => rows.filter((r) => r.price.kind === 'donation').map((r) => r.name.JA);

export default {
  chipWd: { Monday: '月', Tuesday: '火', Wednesday: '水', Thursday: '木', Friday: '金', Saturday: '土', Sunday: '日' },
  cadence,
  time,
  when,
  price: { free: '無料', donation: 'ドネーション制' },
  keywords: 'ダナン 言語交換, ダナン 交流会, ダナン 英会話, ダナン ベトナム語, ダナン 一人旅, ダナン 長期滞在, ダナン ノマド, ダナン 友達, アントゥオン, ミーアン, Da Nang language exchange',

  lede(rows) {
    const top = rows.slice(0, 3).map((r) => `${cadence(r)}${r.start}の${SHORT[r.slug] || r.name.JA}`);
    const first = top.length
      ? `ダナンの言語交換なら、Realityで毎週開催しています。${top.join('、')}など。`
      : 'Realityでは、ダナンの言語交換やおしゃべりの会を開いています。最新の日程はRealityウェブアプリにあります。';
    const entry = rows.some((r) => r.price.kind === 'entry')
      ? '参加費は会ごとに記載のとおりで'
      : rows.some((r) => r.price.kind === 'donation') ? '参加は無料またはドネーション制で' : '参加は無料で';
    const second = `場所は86 Mai Thúc Lân、ミーケービーチに近いアントゥオン（An Thượng）地区です。${entry}、予約はいりません。お店を続けていくために、ドリンクを一杯ご注文ください。`;
    return [first, second];
  },

  faq(rows) {
    const ta = find(rows, 'ta-tay-vietnamese-foreigner-social');
    const vt = find(rows, 'vietnam-talk-culture-language');
    const se = find(rows, 'speak-easy-english-club');
    const donation = donationNames(rows);
    const japanese = rows.filter((r) => /japanese|日本語/i.test(`${r.name.EN} ${r.name.JA}`));
    return [
      {
        q: 'ダナンで言語交換ができる場所は？',
        a: rows.length
          ? `86 Mai Thúc LânにあるRealityで、毎週開いています。${rows.slice(0, 4).map(named).join('、')}。それぞれの次の日程は、このページとRealityウェブアプリにあります。`
          : '86 Mai Thúc LânにあるRealityで開いています。最新の日程はRealityウェブアプリにあります。',
      },
      {
        q: 'ひとりで行っても大丈夫？',
        a: `大丈夫です。ほとんどの人がひとりで来ます。${ta ? 'TA + TÂYではホストが会話カードを配り、グループゲームを始めるので、数分後には誰かと話しているはずです。' : ''}`,
      },
      {
        q: '英語が苦手でも参加できますか？',
        a: `参加できます。レベルを確かめる人はいません。ゆっくり話して、わからなければ聞き返してください。${se ? 'Speak-Easy English Clubは英語を話す練習のための会なので、最初の一歩に向いています。' : ''}${ta ? 'TA + TÂYには会話カードがあるので、話題を用意しておく必要もありません。' : ''}`,
      },
      {
        q: '日本語の会はありますか？',
        a: japanese.length
          ? `あります。${japanese.map(named).join('、')}。`
          : `いまの予定に日本語の会はありません。会話はほとんど英語です。${ta ? 'TA + TÂYでは英語とベトナム語の両方を使います。' : ''}`,
      },
      {
        q: '旅行中に一度だけ参加してもいい？',
        a: 'もちろんです。入会も予約もないので、時間に合わせて来るだけです。定員のある会は、Realityウェブアプリのその会のページに書いてあります。',
      },
      {
        q: '無料ですか？',
        a: `参加は無料で、予約もいりません。${donation.length ? `ただし、${donation.join('、')}はドネーション制です。` : ''}Realityはドリンクの売り上げで成り立っているので、皆さんに一杯注文していただいています。コーヒー、お茶、ジュース、ビール、カクテルがあります。`,
      },
      {
        q: '地元の人も来ますか？外国人だけですか？',
        a: '両方来ます。地元のベトナム人は英語を練習したり、外国人の友だちを作ったりするために。ダナンに住む外国人やデジタルノマド、旅行者は、ベトナム語を少し覚えたり、ここで暮らす人と知り合ったりするために。地元の人と外国人をつなぐ橋になることは、Realityがある理由のひとつです。',
      },
      {
        q: 'ダナンでベトナム語を習える場所は？',
        a: `${vt ? `RealityのVietnam Talk（${when(vt)}）は、あいさつ、自己紹介、料理の注文から始める気軽な会です。説明は英語です。` : ''}しっかり学びたい場合は、ダナン大学外国語大学（University of Foreign Language Studies）が、外国人向けのベトナム語を初級から中級まで教えています。`,
      },
      {
        q: 'Realityはどこにありますか？',
        a: 'ダナンのミーアン（Mỹ An）、アントゥオン（An Thượng）地区の86 Mai Thúc Lânです。ミーケービーチから歩いて数分。毎日11:00から02:00まで営業していて、昼はカフェ、夜はカクテルバーです。',
      },
    ];
  },

  COPY: {
    title: 'ダナンの言語交換・交流会：ひとりでも参加できる毎週の集まり | Reality',
    h1: 'ダナンの言語交換',
    crumb: 'ダナンの言語交換',
    asOf: (d) => `日程はRealityのカレンダーから。${d}更新。`,
    angle: [
      'ダナンでのひとり旅や長期滞在。気がつけば何日もちゃんと会話をしていない、ということがあります。Realityでは、地元のベトナム人、ダナンに住む外国人、デジタルノマド、旅行者が同じテーブルで話しています。',
      '授業ではないので、教科書もレベルテストもありません。来て、ドリンクを一杯注文して、座って話すだけです。会話はほとんど英語です。',
    ],
    listTitle: 'Realityの定例の会',
    speaks: '言語',
    room: '部屋',
    host: 'ホスト',
    next: '次の日程',
    seriesLink: 'すべての日程とこれまでの会',
    none: 'いまは言語交換の予定がありません。これからのイベントはすべてRealityウェブアプリにあります。',
    rsvp: '定員があります。ウェブアプリでRSVPしてください。',
    faqTitle: 'よくある質問',
    elseTitle: 'ほかの練習方法',
    else: [
      { lead: '会のない日は。', body: 'HelloTalkやTandemで、お互いの言葉を教え合えるベトナムの人を見つければ、平日も会話を続けられます。' },
      { lead: 'しっかり学ぶベトナム語。', body: 'ダナン大学外国語大学（University of Foreign Language Studies）が、外国人向けのベトナム語を初級から中級まで教えています。', href: 'https://ufl.udn.vn/eng/', link: 'ufl.udn.vn' },
      { lead: '聞いてみる。', body: 'ダナンに住む外国人が集まる大きなFacebookグループには、小さな集まりのお知らせや、言語交換の相手を探す投稿があります。' },
      { lead: 'Realityのほかの夜。', body: 'パブクイズ、ボードゲーム、カラオケ、オープンマイクも、人と知り合いやすい場です。地元の人と外国人が同じテーブルを囲みます。', href: 'https://app.realitydn.com/?utm_source=website&utm_medium=guide', link: 'フルカレンダー' },
    ],
    findTitle: 'Realityへの行き方',
    find: '86 Mai Thúc Lân、ダナンのミーアン（Mỹ An）、アントゥオン（An Thượng）地区。ミーケービーチから歩いて数分です。毎日11:00〜02:00営業。昼はカフェ、夜はカクテルバーです。',
    map: 'Googleマップで開く',
    webapp: 'Realityウェブアプリ',
    home: 'Reality',
    footer: 'ダナンの言語交換',
  },
};
