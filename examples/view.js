'use strict';
function libraryView(doc,examples){
  return {
    name:doc.info.name,clock:'示例时间',
    intro:'示例数据 · 无音频。切换场景或修改阶段，展开候选查看依据。',
    shortcuts:[['紧张转平静',examples[0].request],
      ['持续平静',{phases:[{ms:8000,must:['平静']}]}],
      ['寻找弦乐',{phases:[{ms:10000,prefer:['弓弦群']}]}]]
  };
}
