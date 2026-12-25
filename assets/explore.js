(async () => {
  const $=id=>document.getElementById(id);
  const stage=document.querySelector("[data-graph]");
  const tooltip=$("graphTooltip"), filter=$("graphType"), count=$("graphCount");
  const search=$("locate"), list=$("rows"), mode=$("mode");
  const picker=$("center"), detail=$("detail");
  const root=document.body.dataset.root;
  const d3=window.d3;
  const graph=await fetch(root+"assets/graph-data.json").then(r=>r.json());
  const byId=new Map(graph.nodes.map(n=>[n.id,n]));
  const ordered=[...graph.nodes].sort((a,b)=>Number(b.type==="problem")-Number(a.type==="problem"));
  let focusId="";
  const names=new Map([...filter.options].map(o=>[o.value,o.text]));
  const svg=d3.select("#knowledgeGraph");
  const viewport=svg.append("g");
  const zoom=d3.zoom().scaleExtent([.25,3]).on("zoom",e=>viewport.attr("transform",e.transform));
  svg.call(zoom);
  let simulation, nodes, links, circles, placeLabels;
  const hide=()=>tooltip.classList.remove("show");
  function show(event,d) {
    tooltip.replaceChildren();
    for(const [tag,text] of [["small",names.get(d.type)],["strong",d.label],["p",d.summary]]){
      const el=document.createElement(tag);
      el.textContent=text;tooltip.append(el);
    }
    tooltip.classList.add("show");
    position(event);
  }
  function position(event){
    const r=stage.getBoundingClientRect();
    const dx=event.clientX-r.left,dy=event.clientY-r.top;
    tooltip.style.left=Math.max(3,dx+tooltip.offsetWidth+20>r.width?dx-tooltip.offsetWidth-12:dx+16)+"px";
    tooltip.style.top=Math.max(3,Math.min(dy+16,r.height-tooltip.offsetHeight-4))+"px";
  }
  function matches(n) {
    return n.label.toLowerCase().includes(search.value.trim().toLowerCase());
  }
  function update(){
    const selected=nodes.filter(matches);
    const text=nodes.length+" 个节点 · "+links.length+" 条关系";
    count.textContent=search.value.trim()?selected.length+" 个匹配 · "+text:text;
    circles.attr("opacity",d=>matches(d)?1:.14);
    viewport.selectAll("text").attr("opacity",d=>matches(d)?1:.1);
    placeLabels();
    if(list.hidden)return;
    list.replaceChildren();
    if(!selected.length)list.textContent="没有匹配节点，请换个关键词。";
    for(const n of selected){
      const row=document.createElement('details'), title=document.createElement('summary');
      title.textContent=(n.sourceKind || names.get(n.type))+" · "+n.label;
      const desc=document.createElement('p');desc.textContent=n.summary;
      const link=document.createElement('a');link.href=root+n.url;link.textContent="阅读原文 →";
      row.append(title,desc,link);
      const group=document.createElement("ul");
      const byId=new Map(nodes.map(n=>[n.id,n]));
      for(const e of links){
        const a=byId.get(e.source.id||e.source), b=byId.get(e.target.id||e.target);
        if(a!==n&&b!==n)continue;
        const li=document.createElement('li'), target=document.createElement('a');
        target.href=root+(a===n?b:a).url;
        target.textContent=a.label+" → "+e.relation+" → "+b.label;
        li.append(target);group.append(li);
      }
      row.append(group);list.append(row);
    }
  }
  function render(){
    hide();simulation?.stop();viewport.selectAll("*").remove();
    const inList=!list.hidden;
    stage.hidden=false;
    const scale=Math.max(1,540/stage.clientWidth);
    const width=stage.clientWidth*scale,height=$("knowledgeGraph").clientHeight*scale;
    svg.attr("viewBox",[0,0,width,height]);
    const type=filter.value;
    const base=new Set(graph.nodes.filter(n=>focusId?n.id===focusId:!type||n.type===type).map(n=>n.id));
    const ids=new Set(base);
    if(type||focusId)for(const e of graph.edges){
      if(base.has(e.source))ids.add(e.target);
      if(base.has(e.target))ids.add(e.source);
    }
    nodes=graph.nodes.filter(n=>ids.has(n.id)).map(n=>({...n}));
    const target=nodes.find(n=>n.id===focusId);
    if(target){target.fx=width/2;target.fy=height/2}
    links=graph.edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).map(e=>({...e}));
    const lines=viewport.append("g").attr("class","graph-links").selectAll("line").data(links).join("line");
    circles=viewport.append("g").attr("class","graph-nodes").selectAll("circle").data(nodes).join("circle")
      .attr("r",d=>d.type==="viewpoint"?8:d.type==="framework"?6:4)
      .attr("fill",d=>d.color)
      .call(d3.drag()
        .on("start",(e,d)=>{hide();if(!e.active)simulation.alphaTarget(.3).restart();d.fx=d.x;d.fy=d.y})
        .on("drag",(e,d)=>{d.fx=e.x;d.fy=e.y})
        .on("end",(e,d)=>{if(!e.active)simulation.alphaTarget(0);d.fx=d===target?width/2:null;d.fy=d===target?height/2:null}))
      .on("mouseenter",show).on("mousemove",position).on("mouseleave",hide)
      .on("click",(_,d)=>location.assign(root+d.url));
    const labels=viewport.append("g").attr("class","graph-labels").selectAll("text")
      .data(focusId?[target,...nodes.filter(n=>n!==target)]:nodes.filter(d=>d.type==="viewpoint"||d.type==="framework")).join("text")
      .text(d=>d.label).attr("font-size",d=>d===target?12:focusId?10:d.type==="viewpoint"?10:8);
    labels.each(function(d){d.textWidth=this.getComputedTextLength()});
    // Prioritize the original viewpoint and framework labels without covering circles.
    placeLabels=()=>{
      const used=[];
      const searching=!!search.value.trim();
      labels.each(function(d){
        if(searching&&!matches(d)){this.style.display="none";return;}
        const w=d.textWidth, y=d.y;
        for(const x of [d.x+10,d.x-10-w]){
          if(x<3||x+w>width-3) continue;
          if(d!==target&&!searching&&nodes.some(n=>n!==d&&Math.abs(n.y-y)<(n.type==="viewpoint"?14:11)&&n.x>x-8&&n.x<x+w+8))continue;
          if(used.some(b=>Math.abs(b.y-y)<14&&b.x<x+w+5&&b.end>x-5))continue;
          used.push({x,y,end:x+w});
          this.setAttribute("x",x);this.setAttribute("y",y+3);this.style.display="";return;
        }
        this.style.display="none";
      });
    }
    simulation=d3.forceSimulation(nodes)
      .force("link",d3.forceLink(links).id(d=>d.id).distance(d=>focusId?115:d.source.type==="viewpoint"?72:48).strength(.25))
      .force("charge",d3.forceManyBody().distanceMax(235).strength(d=>d.type==="viewpoint"?-180:-55))
      .force("center",d3.forceCenter(width/2,height/2))
      .force("x",d3.forceX(width/2).strength(width < 700 ? .052 : .018))
      .force("y",d3.forceY(height/2).strength(.05))
      .force("collision",d3.forceCollide().radius(d=>d.type==="viewpoint"?20:10));
    function tick(){
      for(const n of nodes){
        n.x=Math.min(width-14,Math.max(14,n.x));
        n.y=Math.min(height-14,Math.max(14,n.y));
      }
      lines.attr("x1",d=>d.source.x).attr("y1",d=>d.source.y).attr("x2",d=>d.target.x).attr("y2",d=>d.target.y);
      circles.attr("cx",d=>d.x).attr("cy",d=>d.y);
      placeLabels();
    }
    simulation.tick(245);tick();simulation.on("tick",tick);
    svg.call(zoom.transform,d3.zoomIdentity);
    stage.hidden=inList;
    if(inList)simulation.stop();
    update();
  }
  function choices(){
    const hits=ordered.filter(matches);
    picker.replaceChildren(new Option(hits.length?"选择节点查看关联":"没有匹配节点",""));
    for(const n of hits)picker.add(new Option(n.sourceKind ? n.sourceKind+" · "+n.label : n.label,n.id));
    picker.disabled=!hits.length;
    const preview=search.value.trim()?hits[0]:byId.get(focusId);
    picker.value=preview?.id||"";
    detail.hidden=!preview;
    if(!preview)return;
    const focused=preview.id===focusId;
    detail.querySelector("small").textContent=(preview.sourceKind || names.get(preview.type))+(focused?" · 当前中心":" · 搜索结果");
    detail.querySelector("strong").textContent=preview.label;
    detail.querySelector("p").textContent=preview.summary||"";
    $("readNode").href=root+preview.url;
    $("focusNode").hidden=focused;
  }
  function setCenter(id){
    focusId=id;
    search.value="";filter.value="";
    choices();render();
  }
  function choose(){
    if(picker.value)setCenter(picker.value);
  }
  search.oninput=()=>{
    const reset=focusId||filter.value;
    focusId="";filter.value="";
    choices();
    if(reset)render();else update();
  };
  search.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)choose()};
  picker.onchange=()=>setCenter(picker.value);
  $("focusNode").onclick=choose;
  filter.onchange=()=>{focusId="";search.value="";choices();render()};
  function toggleList(active){
    stage.hidden=active;list.hidden=!active;
    mode.textContent=active?"返回图谱":"关系列表";
    mode.setAttribute("aria-pressed",String(active));
    for(const id of ["plus","minus","graphReset"])$(id).hidden=active;
  }
  mode.onclick=()=>{toggleList(list.hidden);if(list.hidden)render();else update()};
  $("whole").onclick=()=>{toggleList(false);setCenter("")};
  $("plus").onclick=()=>svg.call(zoom.scaleBy,1.25);
  $("minus").onclick=()=>svg.call(zoom.scaleBy,.8);
  $("graphReset").onclick=()=>svg.call(zoom.transform,d3.zoomIdentity);
  choices();render();
})().catch(()=>{document.querySelector("[data-graph]").textContent="图谱加载失败，请刷新后重试。"});
