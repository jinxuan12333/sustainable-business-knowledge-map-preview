// Shared by the browser and the offline review server.
(function () {
  const groups = {
    'why-transform':['转型从哪里开始','转型从哪开始','中小企业如何开始可持续转型','为什么转型','转型起步'],
    'where-to-focus':['怎么选议题','战略聚焦','战略怎么选','如何选择重点'],
    'how-to-implement':['战略落地','战略怎么落地','战略如何落地','战略定了怎么落到部门和指标上','战略怎么落到部门','怎么落实战略','战略执行'],
    'how-to-create-value':['复合价值怎么创造','如何创造价值','创造复合价值'],
    'how-to-transform-organization':['怎么推动变革','如何变革','组织变革'],
    'how-to-govern-risk':['风险治理','风险怎么管','管理风险'],
    'how-to-collaborate':['跨界协作','跨界合作','跨部门协作','如何协同'],
    'how-to-measure':['如何衡量成效','怎么衡量成效','衡量成效','衡量与决策'],
    'five-benchmark-method':['五标法','5标法','五标','5标'],
    'six-dimensional-gem':['六维宝石','d模型','六维图谱','六维宝石图谱'],
    'five-link-implementation':['五环节','实施五环节','落地五环节'],
    'needs-diagnosis':['需求诊断','企业诊断'],
    'strategy-implementation':['战略实施','战略实施工具']
  };
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s，,。！？!?、·“”‘’：:（）()]/gu,'').replaceAll('五标','5标');
  const docs = new WeakMap();
  function rank(index, query) {
    const q = norm(query);
    if(!q) return [];
    let parts=query.split(/\s+/).map(norm).filter(t=>t.length>1);
    if(parts.length<2 || /\d\s+标/.test(query)) parts=[];
    const key=q.replace(/怎么|如何|怎样|可以|应该|什么|呢|请问|的/g,'');
    return index.map(item=>{
      if(!docs.has(item)) docs.set(item,{name:norm(item.title),body:norm(item.text),aliases:(groups[item.url.split('/')[1]]||[]).map(norm)});
      const {name,body,aliases}=docs.get(item);
      const score=name===q?120:aliases.includes(q)?110:name.includes(q)?90:body.includes(q)?55:
        key.length>=2 && name.includes(key)?48:parts.length && parts.every(t=>body.includes(t))?35:
        key.length>=2 && body.includes(key)?25:0;
      return {item,score};
    }).filter(x=>x.score).sort((a,b)=>b.score-a.score).map(x=>x.item);
  }
  globalThis.findKnowledge=rank;
})();
