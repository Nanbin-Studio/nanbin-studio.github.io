/* ============================================================
   Nanbin Studio - Content data config
   Text fields hold i18n ids; translations live in /language/*.json.
   Edit this file to update images, links and structure.
   ============================================================ */

'use strict';

/* ---- Image delivery: multiple gh-proxy mirrors, local repo file as final fallback ---- */
const ASSET_RAW_BASE = 'https://raw.githubusercontent.com/Nanbin-Studio/nanbin-studio.github.io/main/assets/images/';
const ASSET_PROXIES = [
  'https://gh-proxy.com/',
  'https://ghproxy.net/',
  'https://gh-proxy.org/',
  'https://ghfast.top/'
];

function assetUrl(name, step) {
  var i = step || 0;
  if (i >= ASSET_PROXIES.length) return 'assets/images/' + name;
  return ASSET_PROXIES[i] + ASSET_RAW_BASE + name;
}

const SITE_DATA = {
  /* ---- Hero carousel ---- */
  carousel: [
    {
      badge: 'hero.s1.badge',
      title: 'hero.s1.title',       // allows inline markup (rendered as HTML)
      desc: 'hero.s1.desc',
      btnText: 'hero.s1.btn1',
      btnLink: 'https://modrinth.com/mod/nanbin-create-mod',
      btn2Text: 'hero.s1.btn2',
      btn2Link: 'https://github.com/LIEH-SAD/Nanbin-Create-Mod',
      asset: 'slide-1.png',
      image: assetUrl('slide-1.png')
    },
    {
      badge: 'hero.s2.badge',
      title: 'hero.s2.title',
      desc: 'hero.s2.desc',
      btnText: 'hero.s2.btn1',
      btnLink: 'https://modrinth.com/mod/verdant-harvest',
      btn2Text: 'hero.s2.btn2',
      btn2Link: 'https://github.com/LIEH-SAD/Verdant-Harvest',
      asset: 'slide-2.png',
      image: assetUrl('slide-2.png')
    },
    {
      badge: 'hero.s3.badge',
      title: 'hero.s3.title',
      desc: 'hero.s3.desc',
      btnText: 'hero.s3.btn1',
      btnLink: 'https://1827870760.share.123pan.cn/123pan/PKCujv-cue4h',
      btn2Text: 'hero.s3.btn2',
      btn2Link: 'https://afdian.com/a/sadliehbilibili',
      asset: 'slide-3.png',
      image: assetUrl('slide-3.png')
    }
  ],

  showcases: [
    {
      asset: 'mtr-logo.png',
      image: assetUrl('mtr-logo.png'),
      visual: assetUrl('showcase-wiki.webp'),
      visualAsset: 'showcase-wiki.webp',
      title: 'showcase.item1.title',
      desc: 'showcase.item1.desc',
      tags: ["showcase.item1.tag"],
      link: 'https://lieh-sad.github.io/Minecraft-Transit-Railway-Wiki'
    },
    {
      asset: 'lmtr.png',
      image: assetUrl('lmtr.png'),
      visual: assetUrl('showcase-lmtr.webp'),
      visualAsset: 'showcase-lmtr.webp',
      title: 'showcase.item2.title',
      desc: 'showcase.item2.desc',
      tags: ["showcase.item2.tag"],
      link: 'https://modrinth.com/mod/lmtr'
    },
    {
      asset: 'fake-redstone.png',
      image: assetUrl('fake-redstone.png'),
      visual: assetUrl('showcase-fake-redstone.webp'),
      visualAsset: 'showcase-fake-redstone.webp',
      title: 'showcase.item3.title',
      desc: 'showcase.item3.desc',
      tags: ["showcase.item3.tag"],
      link: 'https://modrinth.com/mod/fake-redstone'
    }
  ],

  /* ---- Footer ---- */
  footer: {
    desc: 'footer.desc',
    cols: [
      {
        title: 'footer.col.about',
        links: [
          { text: 'footer.about.intro', href: '#' },
          { text: 'footer.about.join', href: '#' },
          { text: 'footer.about.news', href: '#' },
          { text: 'footer.about.privacy', href: '#' }
        ]
      },
      {
        title: 'footer.col.contact',
        links: [
          { text: 'sadlieh@hotmail.com', href: '#' }
        ]
      }
    ],
  }
};
