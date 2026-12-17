'use strict';

globalThis.cityFieldwork={
  requirements:{...surveyWork.requirements,...monitoringWork.requirements},
};

// The browser previews the same rubric the server applies to committed records.
// Steps 1 and 3 keep their existing multi-select and paired datum questions.
globalThis.cityAssessment = (() => {
  const bank = {};
  function question(step, id, points, phase, title, prompt, choices, correct, explanation) {
    const options=choices.map((text,i)=>['ABCD'[i],text]);
    bank[step]={step,id,points,phase,title,prompt,options,correct,explanation};
  }
  question(2,'terrain',1,'brief','沿河步道的低点',
    '组长问：“先帮我找找，哪段步道可能先积水。柜子里有三张图，想比较地面高低，你会先翻哪张？”',
    ['CAD 总平面图，比较建筑的占地面积','交通网络图，比较道路节点的度数','数字高程模型，比较沿线地面高程','交通网络图，比较各段道路的限速'],'C',
    '数字高程模型（DEM）记录地表高程。沿步道取样能找出低点，判断是否积水还需核对水位基准、排水和连通条件。');
  question(4,'pole',2,'brief','杆高差了十厘米',
    '组长问：“流动站天线高程已经算好。杆子实际高 2.00 m，手簿却填成 1.90 m。杆子竖直，其他条件不变，解算出的地面高程会怎样？”',
    ['偏低 0.10 m','偏高 0.10 m','仅平面坐标偏移 0.10 m','固定解会自动消除杆高误差'],'B',
    '地面高程要从天线参考点高程中减去杆高。少减了 0.10 m，地面就会被抬高 0.10 m。固定解也无法纠正输入错误。');
  question(5,'gsd',1,'launch','桥面细节能看清吗',
    '同一台相机垂直摄影，地面平坦。若相对航高从 100 m 降至 80 m，原来 5 cm/像素的地面采样距离（GSD）约变成多少？',
    ['6.25 cm/像素','5 cm/像素','3.2 cm/像素','4 cm/像素'],'D',
    '同一焦距和像元尺寸下，GSD 与相对航高成正比。5 × 80 ÷ 100 = 4 cm/像素。分辨率提高，但单幅覆盖范围也变小了。');
  question(6,'occlusion',1,'review','蓝框盖住了，岸脚就拍到了吗',
    '航片图幅覆盖了整段河岸，但相邻影像里同一段岸脚都被树冠挡住。要补出这段岸脚的三维形状，哪组影像最有用？',
    ['从岸脚可见的不同机位补拍有重叠的倾斜影像','原机位重复拍摄，增大数码变焦','只提高同一张航片的锐度','重复导入遮挡区的垂直影像，增加相片数量'],'A',
    '图幅覆盖表示拍到了这片区域。三维重建还要求同一点在不同视角下可见并能匹配，遮挡需要通过改变视线解决。');
  question(7,'gcp',2,'brief','三个点该怎么连',
    '组长问：“两座桥的栏杆几乎一样。给点云找控制点时，怎样才能把模型稳稳地放回街区？”',
    ['把三个点都放在同一段笔直栏杆上','把独立检查点也用来拟合，使误差更小','匹配分散、不共线的同名实测点，保留独立检查点','按两个图层的点号顺序直接配对'],'C',
    '同名点指向同一个实物位置。分散的约束能稳定确定空间变换，独立检查点则用来发现错配和残余误差。');
  question(8,'surface',1,'brief','桥面为什么透光',
    '组长问：“点云里的点都有颜色，但从桥面点的缝隙仍能看到河水。哪项操作能先让这些点形成连续表面？”',
    ['将点云整体平移到河面上','按几何邻接关系构建三角网','为每个点增加一个建筑编号','只给点云叠加更高清的照片'],'B',
    '三角网用面片表达几何表面，纹理映射再将照片贴到面片上。外观修复不能代替几何精度检查。');
  question(9,'residual',2,'brief','检查点偏了多远',
    '组长递来一组试算读数。同一检查点的模型坐标减去实测坐标，ΔX 为 3 cm，ΔY 为 −4 cm，ΔH 为 12 cm。这个点的平面位置误差是多少？',
    ['5 cm','7 cm','12 cm','13 cm'],'A',
    '平面误差取两个水平分量的平方和再开方，√(3² + 4²) = 5 cm。12 cm 是高程差，13 cm 则是三维距离。');
  question(10,'identity',1,'brief','桥改名以后',
    '组长问：“临江桥明年可能换名字，也可能重铺桥面。要让历次巡检记录还能找到同一座桥，用什么做关联键最稳妥？”',
    ['桥的当前名称','桥面纹理文件名','每次重建后网格的排列序号','建档时分配并持续维护的唯一对象编号'],'D',
    '单体化让桥梁能被独立选取。稳定的对象编号可以跨名称和模型版本关联属性、观测与维修记录。');
  question(11,'inventory',1,'review','同一栋楼的两台探测器',
    '同一楼层有两台同型号探测器，采样字段也相同。要让值班员从告警追到具体设备，台账中应保留哪组信息？',
    ['型号、出厂批次、报警颜色','设备唯一编号、安装位置、测量量及单位','楼层编号、当前温度、上传频率','设备照片、信号强度、今日最大值'],'B',
    '型号和某次读数都可能相同。唯一编号用于追踪设备，安装位置用于现场核查，测量量和单位说明读数含义。');
  question(12,'association',2,'review','摄像头拍的是哪条路',
    '摄像头装在楼外，离楼墙只有 2 m，镜头却对准路口。要把车速归入正确的道路对象，应先核对什么？',
    ['镜头视场、监测方向与道路对象的空间关系','摄像头到最近建筑中心的直线距离','台账中位置最靠前的道路编号','与其他摄像头相近的采样频率'],'A',
    '安装点描述设备在哪里，观测对象描述它在监测什么。结合视场与路段方向确认后，才能用设备和路段的编号建立关联。');
  question(13,'eventTime',1,'review','晚到的观测',
    '一条水位记录在 08:00:00 采集，网络延迟让它到 08:00:09 才入库。摄像头与水位计时钟已同步，回看同一时刻的现场应怎样配对？',
    ['按入库时间找 08:00:09 的画面','把两个时间取平均再配对','按采集时间找 08:00:00 的画面，另存到达时间','只要两个数据包相邻到达就配对'],'C',
    '采集时刻描述事件发生的时间。到达时刻可用于估计链路延迟，直接用它配对会把迟到的数据放错时间窗。');
  question(14,'cleaning',3,'review','交班前复核清洗记录',
    '温度通道用 999 ℃ 表示缺测，同时出现一对设备编号、帧号和采样时刻完全相同的视频记录。按本次实验的清洗规则，哪份日志可以签字？',
    ['把 999 ℃ 改成 0 ℃，两帧都保留','删除该秒内所有设备的温度和视频记录','用另一栋楼的温度替换 999 ℃，视频按秒只留一帧','标记缺测，用同设备前次有效值补算并留痕，重复帧只计一次'],'D',
    '异常占位值要与真实的零度区分开。补算值需要保留来源。同一时刻可能有多个有效视频帧，去重还要核对来源和帧号。');
  question(15,'tracking',1,'brief','一辆车经过十二帧',
    '组长问：“同一辆车连续出现在 12 帧里。我想知道有多少辆车通过停止线，你会怎么数？”',
    ['累计每一帧的检测框数','跨帧关联成轨迹，按指定方向的过线事件去重计数','只数最后一帧还在画面里的车','相同颜色的检测框只算一辆车'],'B',
    '目标检测给出单帧位置，跟踪把不同帧中的同一目标连起来。按轨迹和方向统计过线事件能避免把驻留车辆反复计数。');
  question(16,'fusion',2,'review','合并后凭什么相信这条记录',
    '融合表中两台设备的采样秒数完全相同，位置却分属两个路口。为了让结果可追溯，应该怎样组织记录？',
    ['仅按采样秒数连接，产生所有组合','按生成文件的顺序逐行拼接','先核对空间对象与采样窗口，再保留来源设备和原记录编号','先对两个路口求平均，再把结果填回每个路口'],'C',
    '相同的采样时刻不代表同一地点。先确认对象，再做时间对齐，保留来源编号，值班员才能查回具体证据。');
  question(17,'fireEvidence',1,'review','能把两处报警拼起来吗',
    '复盘另一组模拟读数。五分钟内甲楼探测器测到 70 ℃ 但未检出烟雾，乙楼探测器检出烟雾但只有 25 ℃。按站内“同一探测器高温且有烟”规则，能确认哪栋楼满足条件？',
    ['两栋都未同时满足，应分别保留异常并核查','甲楼满足，可用乙楼的烟雾补齐','乙楼满足，可用甲楼的高温补齐','同一时间窗足以认定两栋都满足'],'A',
    '联合条件必须在规定的观测对象和时间范围内成立。跨楼拼接会产生误报。这里检验的是课程仿真规则。');
  question(18,'trafficGap',2,'review','少了一条车速记录',
    '三个时段的样本车速依次为 40、25、15 km/h。若最后一条丢失，按本实验“仅对有效样本求算术平均，低于 30 km/h 判为拥堵”的规则，复算后该怎么记录？',
    ['平均 21.7 km/h，判为拥堵','平均 26.7 km/h，结论不变','平均 32.5 km/h，足以认定拥堵已消除','平均 32.5 km/h，未触发阈值，注明缺测可能改变判断'],'D',
    '仅剩两个有效样本，(40 + 25) ÷ 2 = 32.5。原三条均值约 26.7，丢失低速样本会改变判定，不能据此断定现场已恢复。');
  question(19,'bankDepth',2,'review','怎么回答步道上的居民',
    '西岸水尺读数 130 cm，该处岸面在同一零点上方 100 cm。假定水已漫上步道且水面连通，按本次演练积水深度超过 10 cm 为重度，应该报什么？',
    ['水深 130 cm，重度','水深 30 cm，重度','水深 10 cm，轻度','河水上涨了 35 cm，因此积水深 35 cm'],'B',
    '先把水位和岸面换到同一基准，130 − 100 = 30 cm。水位涨幅与路面积水深度是两个量，这一处的结果也不能代表整条步道。');
  const expectedSeconds=[90,90,150,240,100,180,150,90,120,180,210,120,90,240,120,120,150,150,150,600];
  const actions=[
    '划定测区','查阅三份资料','统一三图基准','布点与 RTK 量测','设置航线并采集',
    '核查覆盖并完成补拍','匹配控制点并平差','建网、贴图与修模','量测三个检查点并生成报告','完成楼栋和桥梁建档',
    '定位并登记五台设备','核对设备与观测对象','接通观测数据流','清洗与时间对齐各 6 分，共',
    '复核视频特征','按对象和时间融合数据','核查报警、处置并回看记录','核对三窗车速并处置','复核水位并完成警戒和告知'
  ];
  function read(values, through=19) {
    const valid={};
    for (const q of Object.values(bank)) {
      const answer=values?.[q.step];
      if (q.step<=through && q.options.some(([id])=>id===answer)) valid[q.step]=answer;
    }
    return valid;
  }
  function mark(n,selected) {
    const q=bank[n];
    if (!q) return null;
    const get=key=>q.options.find(([id])=>key===id)?.[1];
    if (!get(selected)) return null;
    const score=selected===q.correct?q.points:0;
    const practice=cityScenarios.weights[n-1]-q.points;
    return {id:q.id,title:q.title,selected,choice:get(selected),correct:q.correct,answer:get(q.correct),
      theory:score,theoryMax:q.points,practice,score:practice+score,
      scoringModel:actions[n-1]+' '+practice+' 分。「'+q.title+'」首次答对得 '+q.points+' 分，答错得 0 分。'};
  }
  function reportParts(value) {
    return cityReportData.sections.map(({key,title},i)=>{
      const text=(value?.[key]||[]).map(block=>block.text || '').join('').replace(/\s/g,'');
      const chars=Array.from(text).length;
      return {section:title,chars,score:chars?[3,4,3][i]:0};
    });
  }
  function preview(draft) {
    // Missing items on already-committed steps predate the new assessment.
    const rows=cityExperiment.steps.map(({number:n,title},i)=>{
      const max=cityScenarios.weights[i];
      let grade=mark(n,draft.knowledge?.[n]);
      if(n===1 && draft.purposeAnswer?.length)grade=cityExperiment.purposeQuiz.grade(draft.purposeAnswer,true);
      if(n===3 && draft.referenceAnswers?.plane)grade=cityExperiment.referenceQuiz.grade(draft.referenceAnswers,true);
      const report=n===20?reportParts(draft.writtenReport).reduce((a,p)=>a+p.score,0):0;
      const points=grade?.score??(n===20?report:max);
      return {number:n,title,points,max,theory:grade?.theory??0,practice:points-(grade?.theory??0)-report,report,
        questions:grade?(n===3?2:1):0};
    });
    const sum=k=>rows.reduce((a,row)=>a+row[k],0);
    return {rows,score:sum('points'),theory:sum('theory'),practice:sum('practice'),report:sum('report'),questions:sum('questions')};
  }
  return {bank,read,mark,reportParts,preview,expectedSeconds};
})();
