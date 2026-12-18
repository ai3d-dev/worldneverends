// Style vocabulary v1. The suggested pairing is an authoring convenience.
// Recipes always store both IDs. Palette swatches run from dark to light.
export const presets = {
  classic:    {label:'Classic',    palette:'original'},
  'retro-90s':{label:'Retro 90s',  palette:'arcade'},
  cinematic:  {label:'Cinematic',  palette:'renaissance-gold'},
  storybook:  {label:'Storybook',  palette:'watercolour'},
  minimal:    {label:'Minimal',    palette:'monochrome'},
  anime:      {label:'Anime',      palette:'original'},
  'anime-vivid':{label:'Anime Vivid',palette:'original'}
}

export const palettes = {
  original:{label:'Original',colors:[]},
  arcade:{label:'Arcade',colors:[
    '#100b24','#302264','#4046bd','#dc285e','#ce41c7','#f46a36',
    '#9a8ff8','#00ce91','#20dcf8','#ffd335','#caff78','#fff6ef'
  ]},
  'renaissance-gold':{label:'Renaissance gold',colors:[
    '#110d0c','#291b17','#48251e','#113e3b','#8e2b21','#835135',
    '#428471','#b57748','#d39537','#ecb96b','#f8d99c','#fff4dc'
  ]},
  watercolour:{label:'Watercolour',colors:[
    '#202c43','#45466c','#76587a','#a76670','#548baf','#82a892',
    '#dfa09a','#96c6d8','#f7c78a','#b7dfce','#fde4b5','#fff8e8'
  ]},
  monochrome:{label:'Monochrome',colors:[
    '#101010','#262626','#3c3c3c','#525252','#686868','#7e7e7e',
    '#949494','#a9a9a9','#bebebe','#d3d3d3','#e8e8e8','#fdfdfd'
  ]}
}
