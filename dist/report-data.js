'use strict';

globalThis.cityReportData = (() => {
  const title = '数字孪生城市多源数据融合与智能态势感知虚拟仿真实验';
  const purpose = '构建城市数字孪生模型，关联居民楼、路口与河岸等真实观测对象，实现多源数据融合，并完成火情应急响应、交通拥堵监控与河岸水位异常预警等典型场景应用';
  const sections = [
    {key:'principle', title:'二、实验原理', words:300, tips:['说明三维坐标如何把设备与居民楼、路口或河岸监测点联系起来。','结合一个观测值，解释异常值处理、时间对齐和多源融合如何影响研判。']},
    {key:'procedure', title:'三、实验步骤', words:500, tips:['按实际顺序记录设备登记、观测接入、清洗与视频分析，以及生成融合记录的过程。','选择一次事件处置，写明地点、观测值和操作结果。可在相应段落插入截图。']},
    {key:'reflection', title:'四、实验心得', words:200, tips:['选择一次火情、拥堵或水位异常研判，说明哪条观测支持了你的判断。','记录遇到的问题、解决办法，以及你会如何验证结论。']},
  ];
  const imageBudget = 1150000;
  const maxText = 12000;
  const requestLimit = 1600000;

  function read(value) {
    const result = {};
    let imageSize = 0;
    for (const {key} of sections) {
      const blocks = value == null ? [{text:''}] : value[key];
      if (!Array.isArray(blocks) || !blocks.length || blocks.length > 65 || blocks.length % 2 !== 1)
        throw new Error('报告章节格式有误。');
      let length = 0;
      result[key] = blocks.map((block, index) => {
        if (index % 2 === 0) {
          if (typeof block?.text !== 'string') throw new Error('报告正文格式有误。');
          length += block.text.length;
          if (length > maxText)
            throw new Error('每个章节最多可填写 12000 字。');
          return {text:block.text};
        }
        const image = block?.image;
        if (typeof image !== 'string') throw new Error('报告截图格式有误。');
        imageSize += image.length;
        if (imageSize > imageBudget)
          throw new Error('报告截图空间已满，请缩小截图或移除部分图片。');
        if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image))
          throw new Error('报告截图格式有误。');
        return {image};
      });
    }
    return result;
  }

  return {title, purpose, sections, read, requestLimit};
})();
