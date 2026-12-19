export type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  image: string;
  previewUrl?: string;
  duration?: number;
  genre?: string;
  source?: 'local' | 'spotify' | 'youtube';
  spotifyId?: string;
  youtubeId?: string;
};

export type Playlist = {
  id: string;
  name: string;
  description: string;
  image?: string;
  tracks: Track[];
  createdAt: number;
};

const deezer = (hash: string) =>
  `https://cdn-images.dzcdn.net/images/cover/${hash}/500x500-000000-80-0-0.jpg`;

export const logoUrl = '/brand/midnight-mark.svg';
export const likedCover = '/brand/liked-songs.svg';
export const defaultCover = '/brand/default-cover.svg';

export const topHits: Track[] = [
  {
    id: 'sabrina-espresso', title: 'Espresso', artist: 'Sabrina Carpenter',
    album: "Short n' Sweet", image: 'https://c.saavncdn.com/111/Espresso-English-2024-20240412064803-500x500.jpg', duration: 175,
    previewUrl: 'https://aac.saavncdn.com/111/cf81f6eb5b6768fe2e1ddf9335124a5f_320.mp4',
  },
  {
    id: 'mariah-all-i-want', title: 'All I Want for Christmas Is You', artist: 'Mariah Carey',
    album: 'Merry Christmas', image: deezer('60d8f7635ead9b3c5e571aec47a8c73e'), duration: 241,
    previewUrl: 'https://aac.saavncdn.com/754/210f13eacbf0689956ff28e0ea09fad9_320.mp4',
  },
  {
    id: 'kelly-underneath', title: 'Underneath the Tree', artist: 'Kelly Clarkson',
    album: 'Wrapped in Red', image: deezer('47dd566001e367363a30e32ff237b856'), duration: 229,
    previewUrl: 'https://aac.saavncdn.com/408/3adcd787975abc9371991f14f842f68a_320.mp4',
  },
  {
    id: 'bobby-jingle', title: 'Jingle Bell Rock', artist: 'Bobby Helms',
    album: 'Jingle Bell Rock', image: deezer('43fc7653ad99c1cc86334fa48b9532f1'), duration: 133,
    previewUrl: 'https://aac.saavncdn.com/807/b5aa55f1aa8071311b62994736f32cf8_320.mp4',
  },
  {
    id: 'ella-texas', title: "Choosin' Texas", artist: 'Ella Langley',
    album: "Choosin' Texas", image: deezer('749ad2ad7609ec768e342bec41078095'), duration: 233,
    previewUrl: 'https://aac.saavncdn.com/640/55091f414a75b793eb7fa84b73fb4b42_320.mp4',
  },
  {
    id: 'ronettes-sleigh', title: 'Sleigh Ride', artist: 'The Ronettes',
    album: 'A Christmas Gift for You', image: deezer('9de4837c00726dfb2eb6dc893de285a3'), duration: 171,
    previewUrl: 'https://aac.saavncdn.com/716/c4b652a8aa6072e982c9302732f553df_320.mp4',
  },
  {
    id: 'nat-christmas', title: 'The Christmas Song', artist: 'Nat King Cole',
    album: 'The Christmas Song', image: deezer('ad4d23c0dfec21890ad50cceb913dcb6'), duration: 194,
    previewUrl: 'https://aac.saavncdn.com/985/131aed0a15dba3d4a4cc3037b7e7b942_320.mp4',
  },
  {
    id: 'wham-last-christmas', title: 'Last Christmas', artist: 'Wham!',
    album: 'Music from the Edge of Heaven', image: deezer('02a714c827c267c60b3d3d99ab4499a4'), duration: 264,
    previewUrl: 'https://aac.saavncdn.com/228/6dd070ad8fa6b52289e2c7a7a06bb06d_320.mp4',
  },
  {
    id: 'ariana-santa', title: 'Santa Tell Me', artist: 'Ariana Grande',
    album: 'Santa Tell Me', image: deezer('5ef0b72019ee21e0cd3b7d021d5c7a37'), duration: 203,
    previewUrl: 'https://aac.saavncdn.com/615/4edba72c8b436fe4ed0f01d937fdf49f_320.mp4',
  },
];

export const trending: Track[] = [
  {
    id: 'adela-nicole', title: 'Nicole Kidman', artist: 'ADELA',
    image: deezer('68502d8730fa4ce6a41e2cb4db6d2fb7'), album: 'Nicole Kidman', duration: 181,
    previewUrl: 'https://aac.saavncdn.com/948/800140ba6f8c322e108958de7fcdfc18_320.mp4',
  },
  {
    id: 'olivia-cure', title: 'the cure', artist: 'Olivia Rodrigo',
    image: deezer('07d6896c8afea3a87dcf9381c3d0e6c7'), album: 'you seem pretty sad for a girl so in love', duration: 297,
    previewUrl: 'https://aac.saavncdn.com/313/9e6ff0f23febe18c81ad1f1f1567f0ce_320.mp4',
  },
  {
    id: 'adela-la', title: "Ain't In LA", artist: 'ADELA',
    image: deezer('68502d8730fa4ce6a41e2cb4db6d2fb7'), album: "Ain't In LA", duration: 187,
    previewUrl: 'https://aac.saavncdn.com/818/c3ef7338a314fe11cbe697dc2843d257_320.mp4',
  },
  {
    id: 'olivia-stupid', title: 'stupid song', artist: 'Olivia Rodrigo',
    image: deezer('07d6896c8afea3a87dcf9381c3d0e6c7'), album: 'you seem pretty sad for a girl so in love', duration: 209,
    previewUrl: 'https://aac.saavncdn.com/361/729bd0cd19bc167e58017f461807b827_320.mp4',
  },
  {
    id: 'malcolm-earrings', title: 'Earrings', artist: 'Malcolm Todd',
    image: deezer('bee99e8730b8fb1ad941bbe2607a5a99'), album: 'Sweet Boy', duration: 145,
    previewUrl: 'https://aac.saavncdn.com/188/c16e8c5b22a92f8c8a151f0e72110a44_320.mp4',
  },
  {
    id: 'tate-housewife', title: 'Housewife', artist: 'Tate McRae',
    image: deezer('0717657c0f9540946fb9813d3383a500'), album: 'Housewife', duration: 208,
    previewUrl: 'https://aac.saavncdn.com/146/d5452a383eb353208917f0c12a27f994_320.mp4',
  },
  {
    id: 'slayyyter-chanel', title: 'brand new chanel$', artist: 'Slayyyter',
    image: deezer('9ec69d6501ea7f617091fedd12dac903'), album: 'brand new chanel$', duration: 238,
    previewUrl: 'https://aac.saavncdn.com/026/7263da563028d7a02278fd96f4ad707b_320.mp4',
  },
  {
    id: 'olivia-maggots', title: 'maggots for brains', artist: 'Olivia Rodrigo',
    image: deezer('07d6896c8afea3a87dcf9381c3d0e6c7'), album: 'you seem pretty sad for a girl so in love', duration: 240,
    previewUrl: 'https://aac.saavncdn.com/142/a0887b0cbd42720ee1b7c90a2797fc65_320.mp4',
  },
  {
    id: 'arctic-505', title: '505', artist: 'Arctic Monkeys',
    image: deezer('6e6ed4cec42a05829e8f7d10d7ef59f3'), album: 'Favourite Worst Nightmare', duration: 253,
    previewUrl: 'https://aac.saavncdn.com/858/05bc60da91c79b1ae7ada03f9b301b1f_320.mp4',
  },
  {
    id: 'weeknd-blinding', title: 'Blinding Lights', artist: 'The Weeknd',
    image: 'https://c.saavncdn.com/820/Blinding-Lights-English-2020-20200912094411-500x500.jpg', album: 'After Hours', duration: 204,
    previewUrl: 'https://aac.saavncdn.com/820/5ddb9a79a5218f85ca9bef170f3a461d_320.mp4',
  },
  {
    id: 'tinashe-melatonin', title: 'Melatonin', artist: 'Tinashe',
    image: deezer('562036c5d7129b7e917e3d444d6d4930'), album: 'Melatonin', duration: 162,
    previewUrl: 'https://aac.saavncdn.com/554/de1afcaa4418f390728753ed937bd9d3_320.mp4',
  },
  {
    id: 'pinkpantheress-stateside', title: 'Stateside + Zara Larsson', artist: 'PinkPantheress',
    image: deezer('f2be3085c69d623de17f54115c31514e'), album: 'Stateside', duration: 168,
    previewUrl: 'https://aac.saavncdn.com/889/7d0c4c7d42b6e9190037aa1149537fc9_320.mp4',
  },
];

export const newMusic: Track[] = [
  {
    id: 'jamie-babydoll', title: 'Babydoll', artist: 'Jamie Miller', duration: 178,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video221/v4/f5/3e/cb/f53ecb2c-a811-1c86-9127-050a27c1163a/26UM1IM46955.crop.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/155/72eb498304d207c942b98408cdb0fa8e_320.mp4',
  },
  {
    id: 'don-party', title: 'Party With The Boys', artist: 'Don Toliver', duration: 155,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video211/v4/a1/b8/13/a1b81374-a291-573e-fa22-7f959281d83c/USATV2611831.sca1.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/983/02582f9c0ba95aa0184daccbc6b9a996_320.mp4',
  },
  {
    id: 'flo-leave', title: 'Leave You (Never)', artist: 'FLO', duration: 173,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video221/v4/9f/d3/6b/9fd36b3f-10b7-497e-f2b9-783f46d99883/26UM1IM44695.crop.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/923/b587282bbfbcd1f56a7de83df0673067_320.mp4',
  },
  {
    id: 'shenseea-garden', title: 'Garden', artist: 'Shenseea', duration: 142,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video211/v4/c3/c9/cc/c3c9cc57-04cc-eda7-041e-4895492090ef/1968749831710101.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/656/9165f020f6b9e51f19f5edb30869c2b4_320.mp4',
  },
  {
    id: 'b2k-cosign', title: 'COSIGN', artist: 'B2K', duration: 241,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video221/v4/a9/17/8c/a9178c7c-41c9-469a-d67e-db7d60e75c99/712132282291_cover.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/194/c078c2f99663db57f5d3debb780d62a7_320.mp4',
  },
  {
    id: 'future-ya-hit', title: 'Ya Hit (feat. Drake, Travis Scott)', artist: 'Future', duration: 214,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video211/v4/51/e7/ea/51e7ea09-ae74-96ab-d218-0009739c02a6/1968749730040101.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/953/9d77707bc40b5fad77aafa6d31af4ce1_320.mp4',
  },
  {
    id: 'lilbaby-party', title: 'Life Of The Party', artist: 'Lil Baby', duration: 296,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video221/v4/c1/68/4f/c1684f03-2117-cae0-a43c-1749e976670b/26UM1IM43018.crop.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/594/d50b909a63b30130084ba3abfad68739_320.mp4',
  },
  {
    id: 'strokes-future', title: 'Lonely in the Future', artist: 'The Strokes', duration: 192,
    image: 'https://is1-ssl.mzstatic.com/image/thumb/Video211/v4/da/4b/d5/da4bd5ea-f8f1-0843-fb23-c6dbfbe15f78/1968748274510101.jpg/384x384sr.jpg',
    previewUrl: 'https://aac.saavncdn.com/005/5b5a1d18d2e2498d521e1fd43bc1b05e_320.mp4',
  },
  {
    id: 'billie-birds', title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish', album: 'HIT ME HARD AND SOFT', duration: 210,
    image: 'https://c.saavncdn.com/707/HIT-ME-HARD-AND-SOFT-English-2024-20240517063536-500x500.jpg',
    previewUrl: 'https://aac.saavncdn.com/707/761fa325ce0600e1463336f0431d82b3_320.mp4',
  },
  {
    id: 'edsheeran-shape', title: 'Shape of You', artist: 'Ed Sheeran', album: 'Divide', duration: 233,
    image: 'https://c.saavncdn.com/570/Tour-Collection-Live-English-2024-20261124115754-500x500.jpg',
    previewUrl: 'https://aac.saavncdn.com/570/ba50fb7888597b9e857fd251e6f2c1f4_320.mp4',
  },
  {
    id: 'arijit-kesariya', title: 'Kesariya', artist: 'Arijit Singh', album: 'Brahmastra', duration: 268,
    image: 'https://c.saavncdn.com/871/Brahmastra-Original-Motion-Picture-Soundtrack-Hindi-2022-20221006155213-500x500.jpg',
    previewUrl: 'https://aac.saavncdn.com/871/c2febd353f3a076a406fa37510f31f9f_320.mp4',
  },
  {
    id: 'anupam-amake', title: 'Amake Amar Moto', artist: 'Anupam Roy', album: 'Durbine Chokh Rakhbo Na', duration: 320,
    image: 'https://c.saavncdn.com/656/Durbine-Chokh-Rakhbo-Na-Bengali-2012-20230728002807-500x500.jpg',
    previewUrl: 'https://aac.saavncdn.com/656/dc77dcf30318581081c8a6588ffa46ed_320.mp4',
  },
];

export const allFeaturedTracks = [...trending, ...newMusic, ...topHits];

export const genres = [
  { name: 'Holiday', color: '#7b2639', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features221/v4/3a/27/e6/3a27e6bd-49cd-f931-154a-c2da80b2bc60/4aa285f3-6c90-4be4-859e-be0d14bd584b.png/640x320sr.jpg' },
  { name: 'Hits', color: '#853044', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/8c/cb/36/8ccb3673-a643-a2aa-92cc-ae8f72d29619/5e9a5a30-eb0a-4ece-93cb-5faaf5d88e3d.png/640x320sr.jpg' },
  { name: 'Pop', color: '#8b2b4a', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/f6/5f/e6/f65fe61e-e23e-8f16-d560-2d245a6131ec/86050962-e8f0-420e-9933-a55591d8f73e.png/640x320sr.jpg' },
  { name: 'Hip-Hop', color: '#713027', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/80/39/bb/8039bbc5-4f01-0184-6875-0dc2cf95d601/a4a7d3ed-5f86-4afe-a871-6e031db8c257.png/640x320sr.jpg' },
  { name: 'Country', color: '#75452f', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/b0/05/40/b0054093-3a98-7517-9fb7-635045625407/5007d83b-790c-47f0-b281-d85786f9e287.png/640x320sr.jpg' },
  { name: 'Dance', color: '#633247', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/b8/3e/44/b83e4491-27d9-a96c-f10f-e9d0d002cc53/b183b57b-3918-4567-ae1b-c69e96edff92.png/640x320sr.jpg' },
  { name: 'Rock', color: '#862b38', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/ea/22/79/ea227969-64b1-c69b-e02c-77cae745e44b/a17cfd6a-9dfa-4a08-80b3-b19a3855e7c2.png/640x320sr.jpg' },
  { name: 'R&B', color: '#63283f', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/99/c6/b3/99c6b3ba-8fbe-5698-4657-0e97b2a00980/e05bc9c2-5f27-4f4b-82e9-52a7b6009415.png/640x320sr.jpg' },
  { name: 'Electronic', color: '#55263e', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/b3/3d/94/b33d9421-8529-72aa-40d3-2f65717a5fbe/a45f2d5b-0681-458b-aaba-9dd8e69b903f.png/640x320sr.jpg' },
  { name: 'K-Pop', color: '#7d304c', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/2c/37/a5/2c37a539-02a0-acf3-7394-1c6eb29da5c0/13998d69-f31a-4826-9d5e-79e9b6ac3db6.png/640x320sr.jpg' },
  { name: 'Alternative', color: '#56263a', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/14/0d/b7/140db750-af9d-a78e-ad47-a6d28ad8f0e3/1d7d5473-8a17-4527-b841-6c054e9d17c4.png/640x320sr.jpg' },
  { name: 'Afrobeats', color: '#79402f', image: 'https://is1-ssl.mzstatic.com/image/thumb/Features/v4/9f/88/13/9f8813c5-c96a-e3c8-38dc-dc805a40a3a7/34de9186-a449-43ce-91c0-f4361100d5f2.png/640x320sr.jpg' },
];

export const moodTiles = [
  { name: 'Pop', colors: ['#9c3449', '#39101e'] },
  { name: 'Hip-Hop', colors: ['#914039', '#3b1718'] },
  { name: 'Chill', colors: ['#6b3845', '#24121d'] },
  { name: 'R&B', colors: ['#753050', '#311425'] },
  { name: 'Electronic', colors: ['#732b3e', '#1e121f'] },
  { name: 'Rock', colors: ['#a03940', '#3e131c'] },
];
