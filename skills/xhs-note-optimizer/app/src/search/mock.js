'use strict';

/**
 * 本地假数据：字段结构与 V1 搜索接口保持同一口径
 * 仅用于无搜索源时跑通全链路
 */
const SAMPLE = [
  {
    title: '谁懂啊！这瓶洗面奶我回购了 8 次',
    author: '小圆脸的护肤日记',
    likes: '2.3万',
    collects: '1.1万',
    comments: '486',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs1/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock1',
    content:
      '真的会谢，用了三年才找到适合自己的洗面奶😭\n干皮姐妹听我说，氨基酸表活的真的不一样。\n第一步：先用温水把脸打湿，别用热水！\n第二步：挤出黄豆大小，在手心搓出泡沫再上脸。\n第三步：T 区多揉 30 秒，脸颊轻轻带过就行。\n洗完不紧绷，这一点就赢了。\n姐妹们还有什么好用的，评论区互相安利一下啊啊啊',
    tags: ['洗面奶', '氨基酸洗面奶', '干皮护肤', '平价好物', '护肤分享'],
  },
  {
    title: '干皮救星！用错洗面奶真的会烂脸',
    author: '一只阿May',
    likes: '1.7万',
    collects: '9800',
    comments: '312',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs2/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock2',
    content:
      '我先说结论：干皮不要碰皂基⚠️\n之前不懂事，用了半年皂基，皮肤屏障直接崩了。\n换成氨基酸之后，一个月就缓过来了。\n重点看成分表前五位，有"月桂酸""肉豆蔻酸"的直接放回去。\n预算 50 以内也有能打的，别被价格绑架。\n干皮姐妹冲！',
    tags: ['干皮护肤', '洗面奶怎么选', '护肤避雷', '成分党'],
  },
  {
    title: '敏感肌洗面奶测评｜8 款实测，只有 2 款能买',
    author: '成分研究所',
    likes: '5.6万',
    collects: '3.2万',
    comments: '1203',
    isVideo: true,
    cover: 'https://picsum.photos/seed/xhs3/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock3',
    content:
      '花了两个月，把市面上卖得好的 8 款氨基酸洗面奶全用了一遍。\n测了起泡度、清洁力、洗后紧绷度、成分安全度四个维度。\n排在前面的两款：一个便宜大碗，一个贵但真的温和。\n踩雷的三款说在视频里了，主要是香精和防腐体系的问题。\n敏感肌真的别乱买，先看这篇。',
    tags: ['洗面奶测评', '敏感肌', '氨基酸洗面奶', '护肤实测'],
  },
  {
    title: '学生党洗面奶推荐｜60 块用一学期',
    author: '穷学生省钱记',
    likes: '8900',
    collects: '6100',
    comments: '204',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs4/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock4',
    content:
      '宿舍姐妹都在问我在用啥洗面奶💸\n其实真的很便宜，一支 60 出头，能用一整个学期。\n关键是不刺激，早上洗完直接上妆也不卡粉。\n学生党不用追求多贵，把屏障养好比啥都强。\n链接放评论区了，别问我在哪买的啦。',
    tags: ['学生党护肤', '平价洗面奶', '宿舍好物', '省钱攻略'],
  },
  {
    title: '洗脸的正确顺序，90% 的人都做错了',
    author: '皮肤管理师小林',
    likes: '3.4万',
    collects: '2.2万',
    comments: '577',
    isVideo: true,
    cover: 'https://picsum.photos/seed/xhs5/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock5',
    content:
      '做了六年皮肤管理，见过太多人洗脸洗错方向。\n① 卸妆和洁面是两件事，不要用洗面奶代替卸妆。\n② 水温 32 度左右最稳，别图爽用热水。\n③ 泡沫要先在手心打好，直接糊脸上等于局部浓度过高。\n④ 洗完 3 分钟内要上水乳，这步比洁面本身还重要。\n把这几步做对，皮肤问题能少一半。',
    tags: ['洗脸方法', '护肤知识', '皮肤管理', '护肤干货'],
  },
  {
    title: '熬夜党必看！这瓶洗面奶救了我的暗沉脸',
    author: '打工人自救指南',
    likes: '1.2万',
    collects: '7400',
    comments: '188',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs6/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock6',
    content:
      '连续加班两周，脸黄得像蜡纸😩\n同事塞给我一支洗面奶，说有提亮成分。\n用了一周，不是那种假白，是通透感回来了。\n当然早睡还是最重要的，我这不是没办法嘛。\n打工人只能在这些小事上自救一下了。',
    tags: ['熬夜护肤', '暗沉', '提亮', '打工人'],
  },
  {
    title: '洗面奶用完了别急着买，先看这 3 点',
    author: '理性的护肤党',
    likes: '7600',
    collects: '5200',
    comments: '143',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs7/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock7',
    content:
      '别被博主一句"全网最好用"带跑。\n第一看表活类型：氨基酸、APG 比皂基温和。\n第二看有没有酒精和高浓度香精。\n第三看你的肤质和季节，夏天和冬天用的可以不一样。\n想清楚这三点，能省下不少冤枉钱。',
    tags: ['洗面奶怎么选', '理性消费', '护肤知识'],
  },
  {
    title: '空瓶记｜今年用空的 6 支洗面奶',
    author: '囤货少女',
    likes: '4.1万',
    collects: '2.6万',
    comments: '733',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs8/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock8',
    content:
      '攒了一年的空瓶终于可以拍了📦\n回购最多的是那支白色的，洗完不假滑。\n有一支网红款我是真的用不下去，味道太冲。\n还有两支是旅行装，出门带着方便。\n空瓶不会骗人，用不完的都说明不好用。',
    tags: ['空瓶记', '洗面奶', '好物分享', '年度爱用'],
  },
  {
    title: '干皮冬天洗面奶怎么选？我踩过的 3 个坑',
    author: '北方干皮日记',
    likes: '6700',
    collects: '4100',
    comments: '96',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs9/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock9',
    content:
      '北方冬天干到起皮，洗面奶选错真的雪上加霜。\n坑一：清洁力越强越好，错，冬天要的是温和。\n坑二：泡沫多就洗得干净，错，泡沫和清洁力没必然关系。\n坑三：洗完立刻敷面膜就行，错，先把水乳补上。\n按这三点换了一支，脸终于不紧绷了。',
    tags: ['干皮', '冬季护肤', '洗面奶', '护肤避雷'],
  },
  {
    title: '这支洗面奶我推给全公司了，真不是我夸张',
    author: '办公室嘴替',
    likes: '2.8万',
    collects: '1.5万',
    comments: '421',
    isVideo: false,
    cover: 'https://picsum.photos/seed/xhs10/600/800',
    url: 'https://www.xiaohongshu.com/explore/mock10',
    content:
      '一开始只是自己用，后来同事看我不卡粉都来问。\n现在办公室里已经传开了，人手一支哈哈哈\n洗感很舒服，不拔干也不假滑，最关键是便宜。\n我们这种天天加班的人，能省一步是一步。\n真心不踩雷，姐妹可以试试。',
    tags: ['办公室好物', '洗面奶推荐', '平价护肤'],
  },
];

async function searchMock({ topN = 10 }) {
  await new Promise((r) => setTimeout(r, 120));
  return SAMPLE.slice(0, topN).map((n, i) => ({ ...n, noteId: `mock${i + 1}` }));
}

module.exports = { searchMock };
