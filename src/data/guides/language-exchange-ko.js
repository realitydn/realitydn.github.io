// The Korean words on the language exchange guide (/ko/language-exchange/).
// Written for the Korean reader, not translated from the English page. What
// people type (Naver + Google suggestions, 31.12.26): 다낭 한달살기, 다낭 혼자
// 여행, 다낭 친구 만들기, 다낭 외국인 펍, 다낭 안트엉거리, 다낭 베트남어; 다낭
// 언어교환 itself is rare, so the page answers the first ones too.
// Nobody should read this page and expect a Korean event: the page says which
// languages are spoken, and the "한국어 모임" answer is made from the rows.
//
// Same shape as language-exchange-ja.js; language-exchange-copy.js picks one.
// Drafted by Claude 31.12.26; not yet read by a native speaker.

const WD = { Monday: '월요일', Tuesday: '화요일', Wednesday: '수요일', Thursday: '목요일', Friday: '금요일', Saturday: '토요일', Sunday: '일요일' };

const SHORT = {
  'ta-tay-vietnamese-foreigner-social': 'TA + TÂY(베트남인·외국인 교류 모임)',
  'vietnam-talk-culture-language': 'Vietnam Talk(생활 베트남어)',
  'speak-easy-english-club': 'Speak-Easy English Club(영어 말하기)',
  'coffee-conversation': 'Coffee + Conversation(영어 대화)',
};

const cadence = (row) => {
  const wd = WD[row.weekday] || row.weekday;
  if (row.cadence === 'weekly') return `매주 ${wd}`;
  if (row.cadence === 'fortnightly') return `격주 ${wd}`;
  return wd;
};
const time = (row) => (row.end ? `${row.start}–${row.end}` : `${row.start}부터`);
const when = (row) => `${cadence(row)} ${time(row)}`;

const find = (rows, slug) => rows.find((r) => r.slug === slug);
const named = (r) => `${r.name.KO} (${when(r)})`;
const donationNames = (rows) => rows.filter((r) => r.price.kind === 'donation').map((r) => r.name.KO);

export default {
  chipWd: { Monday: '월', Tuesday: '화', Wednesday: '수', Thursday: '목', Friday: '금', Saturday: '토', Sunday: '일' },
  cadence,
  time,
  when,
  price: { free: '무료', donation: '기부제' },
  keywords: '다낭 언어교환, 다낭 언어 교환, 다낭 외국인 친구, 다낭 친구 만들기, 다낭 영어 회화, 다낭 베트남어, 다낭 한달살기, 다낭 혼자 여행, 안트엉, 미안, Da Nang language exchange',

  lede(rows) {
    const top = rows.slice(0, 3).map((r) => `${cadence(r)} ${r.start} ${SHORT[r.slug] || r.name.KO}`);
    const first = top.length
      ? `다낭 언어교환 모임, Reality에서 매주 열려요. ${top.join(', ')}.`
      : 'Reality에서는 다낭 언어교환과 대화 모임이 열려요. 최신 일정은 Reality 웹앱에 있어요.';
    const entry = rows.some((r) => r.price.kind === 'entry')
      ? '입장료는 모임마다 적혀 있고'
      : rows.some((r) => r.price.kind === 'donation') ? '입장은 무료 또는 기부제이고' : '입장은 무료이고';
    const second = `주소는 86 Mai Thúc Lân, 미케 해변에서 가까운 안트엉(An Thượng) 지역이에요. ${entry} 예약은 필요 없어요. 공간이 계속 열려 있을 수 있게 음료 한 잔은 꼭 주문해 주세요.`;
    return [first, second];
  },

  faq(rows) {
    const ta = find(rows, 'ta-tay-vietnamese-foreigner-social');
    const vt = find(rows, 'vietnam-talk-culture-language');
    const se = find(rows, 'speak-easy-english-club');
    const donation = donationNames(rows);
    const korean = rows.filter((r) => /korean|한국/i.test(`${r.name.EN} ${r.name.KO}`));
    return [
      {
        q: '다낭에서 언어교환은 어디서 할 수 있나요?',
        a: rows.length
          ? `86 Mai Thúc Lân에 있는 Reality에서 매주 열려요. ${rows.slice(0, 4).map(named).join(', ')}. 모임별 다음 날짜는 이 페이지와 Reality 웹앱에 있어요.`
          : '86 Mai Thúc Lân에 있는 Reality에서 열려요. 최신 일정은 Reality 웹앱에 있어요.',
      },
      {
        q: '혼자 가도 되나요?',
        a: `네, 대부분 혼자 와요.${ta ? ' TA + TÂY에서는 진행자가 대화 카드를 나눠 주고 그룹 게임을 시작하기 때문에, 몇 분만 지나면 누군가와 이야기하고 있을 거예요.' : ''}`,
      },
      {
        q: '영어를 잘 못해도 괜찮나요?',
        a: `괜찮아요. 실력을 확인하는 사람은 없어요. 천천히 말하고, 못 알아들으면 다시 물어보면 돼요.${se ? ' Speak-Easy English Club은 영어 말하기를 연습하는 시간이라 처음 시작하기 좋아요.' : ''}${ta ? ' TA + TÂY에는 대화 카드가 있어서 이야깃거리를 미리 준비하지 않아도 돼요.' : ''}`,
      },
      {
        q: '한국어 모임도 있나요?',
        a: korean.length
          ? `네. ${korean.map(named).join(', ')}.`
          : `지금 일정에는 한국어 모임이 없어요. 대화는 대부분 영어로 해요.${ta ? ' TA + TÂY에서는 영어와 베트남어를 함께 써요.' : ''}`,
      },
      {
        q: '여행 중에 하루만 가도 되나요?',
        a: '네. 가입도 예약도 없으니 시간에 맞춰 오면 돼요. 인원이 정해진 모임이라면 Reality 웹앱의 그 모임 페이지에 적혀 있어요.',
      },
      {
        q: '무료인가요?',
        a: `입장은 무료이고 예약도 필요 없어요.${donation.length ? ` 다만 ${donation.join(', ')}은 기부제예요.` : ''} Reality는 음료를 팔아 운영하는 곳이라 모두 한 잔씩 주문해요. 커피, 차, 주스, 맥주, 칵테일이 있어요.`,
      },
      {
        q: '현지인도 오나요, 외국인만 오나요?',
        a: '둘 다 와요. 베트남 현지인은 영어를 연습하고 외국인 친구를 사귀러 오고, 다낭에 사는 외국인과 디지털 노마드, 여행자는 베트남어를 조금 배우고 이곳에 사는 사람들을 만나러 와요. 현지인과 외국인을 잇는 다리가 되는 것이 Reality가 있는 이유 중 하나예요.',
      },
      {
        q: '다낭에서 베트남어를 배울 수 있는 곳이 있나요?',
        a: `${vt ? `Reality의 Vietnam Talk(${when(vt)})는 인사, 자기소개, 음식 주문부터 시작하는 편한 자리예요. 설명은 영어로 해요. ` : ''}체계적인 수업을 원한다면 다낭대학교 외국어대학(University of Foreign Language Studies)에서 외국인을 위한 베트남어를 초급부터 중급까지 가르쳐요.`,
      },
      {
        q: 'Reality는 어디에 있나요?',
        a: '다낭 미안(Mỹ An)의 안트엉(An Thượng) 지역, 86 Mai Thúc Lân에 있어요. 미케 해변에서 걸어서 몇 분 거리예요. 매일 11:00부터 02:00까지 열고, 낮에는 카페, 밤에는 칵테일 바예요.',
      },
    ];
  },

  COPY: {
    title: '다낭 언어교환 모임: 혼자 가도 되는 현지인·외국인 교류 | Reality',
    h1: '다낭 언어교환',
    crumb: '다낭 언어교환',
    asOf: (d) => `Reality 캘린더 기준, ${d} 업데이트.`,
    angle: [
      '다낭에서 한달살기를 하거나 혼자 여행하다 보면, 며칠째 제대로 된 대화를 못 했다는 걸 문득 깨달을 때가 있어요. Reality에서는 베트남 현지인, 다낭에 사는 외국인, 디지털 노마드, 여행자가 한 테이블에 앉아 이야기해요.',
      '수업이 아니라서 교재도 레벨 테스트도 없어요. 와서 음료 한 잔 주문하고, 앉아서 이야기하면 돼요. 대화는 대부분 영어로 해요.',
    ],
    listTitle: 'Reality의 정기 모임',
    speaks: '언어',
    room: '공간',
    host: '진행',
    next: '다음 일정',
    seriesLink: '전체 일정과 지난 모임 보기',
    none: '지금은 예정된 언어 모임이 없어요. 앞으로 열리는 모든 이벤트는 Reality 웹앱에 있어요.',
    rsvp: '인원이 정해져 있어요. 웹앱에서 RSVP해 주세요.',
    faqTitle: '자주 묻는 질문',
    elseTitle: '다른 연습 방법',
    else: [
      { lead: '모임이 없는 날.', body: 'HelloTalk이나 Tandem에서 언어를 서로 가르쳐 줄 베트남 사람을 찾아 주중에도 대화를 이어 갈 수 있어요.' },
      { lead: '제대로 된 베트남어 수업.', body: '다낭대학교 외국어대학(University of Foreign Language Studies)에서 외국인을 위한 베트남어를 초급부터 중급까지 가르쳐요.', href: 'https://ufl.udn.vn/eng/', link: 'ufl.udn.vn' },
      { lead: '물어보기.', body: '다낭에 사는 외국인들이 모인 큰 Facebook 그룹에는 작은 모임 소식이나 언어교환 상대를 찾는 글이 올라와요.' },
      { lead: 'Reality의 다른 저녁.', body: '펍 퀴즈, 보드게임, 노래방, 오픈 마이크도 사람을 만나기 쉬운 자리예요. 현지인과 외국인이 같은 테이블에 앉아요.', href: 'https://app.realitydn.com/?utm_source=website&utm_medium=guide', link: '전체 캘린더' },
    ],
    findTitle: 'Reality 오시는 길',
    find: '86 Mai Thúc Lân, 다낭 미안(Mỹ An)의 안트엉(An Thượng) 지역. 미케 해변에서 걸어서 몇 분 거리예요. 매일 11:00–02:00, 낮에는 카페, 밤에는 칵테일 바예요.',
    map: 'Google 지도에서 열기',
    webapp: 'Reality 웹앱',
    home: 'Reality',
    footer: '다낭 언어교환',
  },
};
