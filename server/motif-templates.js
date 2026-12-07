// Executable rules for skills/dunhuang-pattern-transfer/SKILL.md.
export const CATEGORIES=Object.freeze({
 'zan-male':'古风男士发簪，长杆造型，簪头为装饰重点',
 jade:'古风男士玉佩，轮廓完整，纹样环绕排布',
 hat:'古风男士帽饰，保持正面轮廓和布料结构',
 paofu:'古风男士袍服，保持交领宽袖和束腰结构',
 guanfu:'古风男士官服，保持圆领、宽袖和束带结构',
 zan:'古风女士发簪，簪杆精致，簪头纹样疏密协调',
 chai:'古风女士双股发钗，装饰集中在钗头',
 earrings:'古风女士成对耳环，纹样适配坠饰轮廓',
 quju:'古风女士曲裾汉服，保持曲裾交领的正面结构',
 ruqun:'古风女士襦裙，保持短襦长裙的正面结构',
});
export const TEMPLATE_REQUIRED=new Set(['hat','paofu','guanfu','quju','ruqun']);
export const CLOTHING_COLORS=Object.freeze({
 original:{name:'原色',hex:'#E8E4DE'},
 ivory:{name:'米白',hex:'#D9C9AD'},
 red:{name:'赭红',hex:'#985642'},
 green:{name:'石绿',hex:'#71877B'},
 blue:{name:'石青',hex:'#536E7E'},
});

export function buildMotifPrompt({productId,request='',references=[],scales={},baseColor=null,accessoryColor=null,hasPrevious=false}){
 const category=CATEGORIES[productId];
 if(!category)throw new Error('请选择受支持的服饰或首饰品类');
 const needsTemplate=TEMPLATE_REQUIRED.has(productId);
 const templateIndex=needsTemplate?(hasPrevious?2:1):null;
 const firstMotifIndex=(hasPrevious?1:0)+(needsTemplate?1:0)+1;
 const imageRules=[];
 if(hasPrevious)imageRules.push('图1是上一轮已生成的设计图，以它为本轮修改的起点；保留用户未要求改变的造型、纹样和构图。');
 if(needsTemplate)imageRules.push(`图${templateIndex}是本次请求提供的空白模板；锁定其正面轮廓、比例和结构，不改版型。`);
 else imageRules.push('此品类不使用模板，依据纹样素材自主设计符合品类的完整造型。');
 const referenceRules=references.map((reference,index)=>{
  const name=reference.name?`「${reference.name}」`:'';
  const regions=reference.positions?.length?`；在${reference.positions.join('、')}作为优先纹样`:'；用于整件单品的辅助、点缀与柔和过渡';
  return `图${firstMotifIndex+index}为采集纹样${name}${regions}。`;
 }).join('');
 const sizeRules=Object.entries(scales).map(([position,value])=>`${position}${value}%`).join('、');
 const colorRule=needsTemplate&&productId!=='hat'
  ?`服饰底色严格采用${baseColor.name} ${baseColor.hex}，不要从纹样素材推断或改变底色。`
  :accessoryColor?`首饰材质色调参考${accessoryColor}，不强制改变纹样本身颜色。`:'';
 const userRule=request.trim()?`本轮用户要求：${request.trim()}。优先执行该要求，同时保持品类和模板结构约束。`:'';
 const positive=[
  `${category}。单件古风产品效果图，正面居中，纯白背景，高清写实，材质自然。`,
  ...imageRules,referenceRules,
  '所有采集纹样都参与设计；分区勾选纹样优先用于对应区域，其他采集纹样作为少量辅助和过渡，不把某一区域的主纹样移到别的区域。',
  sizeRules?`各区域纹样相对大小分别为${sizeRules}；大小只影响对应区域，不作为密度数值。`:'',
  colorRule,
  '提取独立纹样单元再重组排布，保留原纹样形状、明暗与颜色。主纹样从区域中心向边缘逐渐缩小、疏散、淡化，以采集素材中的细小云纹、花纹、边饰柔和衔接留白；纹样随面料褶皱与接缝自然变化，大小有层次。',
  '不要整张贴图、机械平铺、拉伸纹样、硬切边界或截断纹样。',
  userRule,
 ].filter(Boolean).join('');
 const negative='人脸、人体、手脚、背面、文字、水印、logo、花草布景、复杂背景、外来图案、模糊、低细节、纹样扭曲、服饰变形';
 return `【正向提示词】\n${positive}\n【反向提示词】\n${negative}`;
}
