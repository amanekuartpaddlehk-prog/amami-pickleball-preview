// 参加者向け案内の文言（申し込み画面と案内ページで同じ文言を使う）
//
// 【協会の確認待ち】
//   ・お子さまの参加条件（年齢の目安、保護者の同伴の範囲、子ども料金の有無）
//   ・申し込み締切後の当日参加の扱い
// 下の文面は一般的な案文です。協会の方針が決まったら、ここだけ直せば申し込み画面にも案内ページにも反映されます。

export interface NoticeBlock {
  id: 'noshow' | 'children' | 'cancel' | 'fee' | 'health'
  icon: string
  title: string
  points: string[]
}

export const NOTICE_NOSHOW: NoticeBlock = {
  id: 'noshow',
  icon: '🚫',
  title: '申し込みなしの当日参加はできません',
  points: [
    '参加するには、事前の申し込みが必要です。',
    '申し込みの締切後に、連絡なく当日参加することはできません。',
    'コートの数に限りがあるため、当日急に来られても、お受けできない場合があります。',
    '参加が決まったら、締切までに申し込みをお願いします。',
  ],
}

export const NOTICE_CHILDREN: NoticeBlock = {
  id: 'children',
  icon: '🧒',
  title: 'お子さまが参加する場合',
  points: [
    '保護者（または責任ある大人）の同伴をお願いします。お子さまだけでの参加はできません。',
    '同伴の方は、コートの中でも外でも、お子さまから目を離さないようにしてください。',
    'コートの周りで走り回る、ボールやパドルを振り回す、プレー中のほかのコートに入る、などは危険です。やめるよう声をかけてください。',
    'お子さまも、参加人数に含めて申し込んでください。',
    'ケガや事故に備えて、保険の加入状況などは、各自でご確認ください。',
  ],
}

export const NOTICE_CANCEL: NoticeBlock = {
  id: 'cancel',
  icon: '📝',
  title: '変更・キャンセル',
  points: [
    '申し込み完了の画面に出る「変更・キャンセル用リンク」から、人数の変更とキャンセルができます。リンクは大切に保存してください。',
    '人数の変更は、申し込みの締切までです。',
    '参加できなくなったときは、お早めにキャンセルしてください。ほかの方の参加につながります。',
  ],
}

export const NOTICE_FEE: NoticeBlock = {
  id: 'fee',
  icon: '💴',
  title: '参加費',
  points: [
    '参加費は、当日、現金でお支払いください。',
    '参加費は、実際に参加した人数で計算します。',
  ],
}

export const NOTICE_HEALTH: NoticeBlock = {
  id: 'health',
  icon: '🩹',
  title: '体調・ケガ',
  points: [
    '体調がすぐれないときは、無理をせず、参加を見合わせてください。',
    'こまめに水分をとり、気分が悪くなったら、すぐに休んでスタッフに伝えてください。',
    'ケガをしたときも、すぐにスタッフへお知らせください。',
  ],
}

// 案内ページ「注意事項」の並び順
export const NOTICE_BLOCKS: NoticeBlock[] = [NOTICE_NOSHOW, NOTICE_CHILDREN, NOTICE_CANCEL, NOTICE_FEE, NOTICE_HEALTH]

// 申し込みフォームに出す短い版（この2つに確認チェックを求める）
export const NOTICE_FORM_POINTS: string[] = [
  '申し込みなしの当日参加はできません。締切後に連絡なく来られても、コートに限りがあるため、お受けできない場合があります。',
  'お子さまが参加する場合は、保護者の同伴と見守りが必要です。お子さまも参加人数に含めて申し込んでください。',
]

export const GUIDE_PATH = '/sports/guide/'

export type GuideTabId = 'about' | 'rules' | 'manner' | 'notice'
