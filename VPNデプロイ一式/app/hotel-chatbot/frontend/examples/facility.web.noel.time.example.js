window.__FACILITY_WEB_CONFIG__ = {
    facilityId: 'HKN000TIME',
    ragApiBase: '/yado-chat/noel/time',
    supportEmail: 'welcomeguests002@gmail.com',
    title: 'やどチャット',
    welcomeMessage:
        'こんにちは、in the meantime のAIオペレーターです。\n箱根・二ノ平で、温泉・サウナ・軒下BBQを楽しめる一棟貸し別荘を提供しております。\nご不明点やご不安な点があれば、お気軽にご相談ください。',
    quickActions: [
        { intentId: 'check_time', label: 'チェックイン／チェックアウトの時間', text: 'チェックイン/アウト' },
        { intentId: 'early_checkin', label: 'アーリーチェックイン', text: 'アーリーチェックイン' },
        { intentId: 'amenities', label: 'アメニティ', text: 'アメニティ・設備' },
        { intentId: 'parking', label: '駐車場の台数', text: '駐車場について' },
    ],
    fixedFaqs: [
        {
            id: 'check_time',
            label: 'チェックイン／チェックアウトの時間',
            answer: 'チェックインは16:00から、チェックアウトは翌11:00までです。\n当施設は無人運営で、鍵はキーボックスから受け取る方式です。\nキーボックス番号はチェックイン日前日にご案内します。'
        },
        {
            id: 'early_checkin',
            label: 'アーリーチェックイン',
            answer: 'アーリーチェックインは原則できません。\nただし、前日の予約状況や清掃状況などにより例外的にご相談いただける場合があります。\n例外的にご案内する場合は、1時間あたり5,000円の追加料金がかかります。'
        },
        {
            id: 'amenities',
            label: 'アメニティ',
            answer: '【バスルーム】\n・シャンプー\n・コンディショナー\n・ボディソープ / ボディスポンジ\n・洗顔クリーム / 化粧水 / 乳液\n・ドライヤー / ヘアアイロン\n・くし / ヘアゴム / ヘアバンド\n・歯ブラシ\n・バスタオル / フェイスタオル\n\n【キッチン】\n・食器 / カトラリー（8セット）\n・子供用食器 / カトラリー（2セット）\n・鍋 / フライパン\n・冷蔵庫 / 冷凍庫\n・電子レンジ\n・電気ポット\n・5.5合炊飯器\n・IHコンロ\n・持ち運びIHコンロ\n・BBQグリル\n・調味料（オリーブオイル・塩・胡椒・醤油）\n\n【室内設備】\n・Wi-Fi\n・プロジェクター\n・スピーカー\n・床暖房'
        },
        {
            id: 'parking',
            label: '駐車場の台数',
            answer: '駐車場は敷地内に3台分ございます。\n縦列駐車で、予約は不要です。\n冬季はスタッドレスタイヤの装着が必要です。'
        }
    ],
};
