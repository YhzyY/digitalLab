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
  question(2,'terrain',1,'review','沿河步道的低点',
    '雨后巡查前，你想找出沿河步道上地势较低、容易积水的位置。用刚才查阅的哪份资料，比较什么数据最合适？',
    ['CAD 总平面图，比较建筑的占地面积','交通网络图，比较各路口连接的道路数量','数字高程模型，比较沿线地面高程','交通网络图，比较各段道路的限速'],'C',
    '数字高程模型（DEM）记录地表高程。沿步道取样能找出低点，判断是否积水还需核对水位基准、排水和连通条件。');
  question(4,'pole',2,'review','杆高差了十厘米',
    '用 RTK 测量时，对中杆竖直，实际杆高为 2.00 m，手簿里却填了 1.90 m。天线参考点的高程测得准确，算出的地面高程会比实际值高还是低？相差多少？',
    ['偏低 0.10 m','偏高 0.10 m','仅平面坐标偏移 0.10 m','固定解会自动消除杆高误差'],'B',
    '地面高程要从天线参考点高程中减去杆高。少减了 0.10 m，地面就会被抬高 0.10 m。固定解也无法纠正输入错误。');
  question(5,'gsd',1,'launch','桥面细节能看清吗',
    '无人机在平坦的地面上方垂直向下拍摄。航高为 100 m 时，地面采样距离（GSD）为 5 cm/像素。相机和焦距不变，航高降到 80 m 后，GSD 是多少？',
    ['6.25 cm/像素','5 cm/像素','3.2 cm/像素','4 cm/像素'],'D',
    '同一焦距和像元尺寸下，GSD 与相对航高成正比。5 × 80 ÷ 100 = 4 cm/像素。分辨率提高，但单幅覆盖范围也变小了。');
  question(7,'gcp',2,'brief','换个航向，找回同一个路角',
    '无人机掉头后又拍到了同一个路口。请对照公园和人行横道的位置，找出航片乙中与航片甲黄圈内的 P 点对应的路缘转角。它是哪个点？',
    ['左上角','右上角','右下角','左下角'],'C',
    'P 位于公园东南角，紧挨人行横道。乙图旋转了 180°，公园转到了右下方。拼接时要匹配同一个地物上的同一个位置，错连到街对面会让重建的点偏离实地。');
  question(8,'surface',1,'brief','怎样让桥面连成一片',
    '放大桥面后，能从彩色点云的空隙里看到河水。要让这些离散的点形成连续的桥面，下一步该怎么做？',
    ['将点云整体平移到河面上','把桥面上相邻的点连接成三角网','为每个点增加一个建筑编号','只给点云叠加更高清的照片'],'B',
    '三角网用面片表达几何表面，纹理映射再将照片贴到面片上。外观修复不能代替几何精度检查。');
  question(9,'residual',2,'brief','误差计算',
    '同一检查点的模型坐标与外业实测坐标相比，X 方向相差 3 cm，Y 方向相差 −4 cm，高程相差 12 cm。这个点在水平面上偏离了多少厘米？',
    ['5 cm','7 cm','12 cm','13 cm'],'A',
    '平面误差取两个水平分量的平方和再开方，√(3² + 4²) = 5 cm。12 cm 是高程差，13 cm 则是三维距离。');
  question(10,'identity',1,'dialogue','桥改名以后',
    '假如临江桥明年改了名，翻修后还要重建模型。你会用什么把新旧巡检记录都关联到这座桥上？',
    ['桥的当前名称','桥面纹理文件名','每次重建后网格的排列序号','建档时分配并持续维护的唯一对象编号'],'D',
    '单体化让桥梁能被独立选取。稳定的对象编号可以跨名称和模型版本关联属性、观测与维修记录。');
  question(12,'association',2,'review','摄像头拍的是哪条路',
    '一台摄像头装在楼旁，镜头朝向路口。要确定它测到的车速应该记在哪条路上，最需要核对哪项信息？',
    ['镜头朝向和画面实际覆盖的车道','摄像头到最近建筑中心的直线距离','设备台账中排在第一位的道路编号','摄像头每秒拍摄的画面数量'],'A',
    '安装点描述设备在哪里，观测对象描述它在监测什么。结合视场与路段方向确认后，才能用设备和路段的编号建立关联。');
  question(13,'eventTime',1,'review','该回看哪一秒的录像',
    '水位计在 08:00:00 测得一次水位。由于网络延迟，值班室到 08:00:09 才收到这条记录。水位计和路口摄像头的时钟已同步。要查看测量水位那一刻的路口车流，应回看哪一秒的录像？',
    ['08:00:09，值班室收到记录的时刻','08:00:04，数据传输途中的时刻','08:00:00，水位计测量的时刻','07:59:51，从测量时刻再往前推 9 秒'],'C',
    '水位计在 08:00:00 完成测量，所以要看 08:00:00 的录像。晚到的 9 秒是传输延迟。接收时间可以用来排查网络问题，不能代替测量时间。');
  question(15,'tracking',1,'review','视频帧中的对象识别',
    '红绿灯路口的摄像头在变灯时刻快速拍摄了12帧连续画面，现在需统计这个方向的过线车辆数，怎样避免同一辆车被重复计算？',
    ['累计每一帧的检测框数','在连续画面中跟踪同一辆车，按指定方向过线时计一次','只数最后一帧还在画面里的车','相同颜色的检测框只算一辆车'],'B',
    '目标检测给出单帧位置，跟踪把不同帧中的同一目标连起来。按轨迹和方向统计过线事件能避免把驻留车辆反复计数。');
  question(16,'fusion',2,'review','怎样查回数据来源',
    '两个路口的摄像头在同一秒都拍到了车辆。合并记录时，怎样才能区分两个路口的车流，并让值班员查回每条记录对应的原始画面？',
    ['把同一秒的记录全部配对','按生成文件的顺序逐行拼接','先按路口和拍摄时间匹配，再保留摄像头编号和原始记录编号','先对两个路口求平均，再把结果填回每个路口'],'C',
    '相同的采样时刻不代表同一地点。先确认对象，再做时间对齐，保留来源编号，值班员才能查回具体证据。');
  question(17,'fireEvidence',1,'review','能把两处报警拼起来吗',
    '本次演练要求同一台探测器在 5 分钟内测得温度超过 60 ℃，并检出烟雾。甲楼测得 70 ℃，没有烟雾。乙楼有烟雾，温度只有 25 ℃。哪栋楼满足联合报警条件？',
    ['两栋楼都不满足，应分别核查各自的异常','只有甲楼满足，因为温度超过了 60 ℃','只有乙楼满足，因为检出了烟雾','两栋楼都满足，因为两种异常发生在同一时段'],'A',
    '联合条件必须在规定的观测对象和时间范围内成立。跨楼拼接会产生误报。这里检验的是课程仿真规则。');
  question(18,'trafficGap',2,'review','少了一条车速记录',
    '路口连续三次测得的车速分别为 40、25、15 km/h，系统只收到前两条。本实验用收到的有效读数计算平均车速，低于 30 km/h 时判为拥堵。值班记录该怎么写？',
    ['平均 21.7 km/h，判为拥堵','平均 26.7 km/h，结论不变','平均 32.5 km/h，足以认定拥堵已消除','平均 32.5 km/h，未触发拥堵提示，注明缺失的读数可能影响判断'],'D',
    '仅剩两个有效样本，(40 + 25) ÷ 2 = 32.5。三条数据的平均值是 26.66…，监控屏截取一位小数显示 26.6。丢失低速样本会改变判定，不能据此断定现场已恢复。');
  question(19,'bankDepth',2,'review','怎么回答步道上的居民',
    '河水已漫上西岸步道，步道上的水面与河面齐平。水尺读数为 130 cm，步道路面比水尺零点高 100 cm。本次演练把积水超过 10 cm 定为重度。这一处的积水有多深，属于哪个等级？',
    ['水深 130 cm，重度','水深 30 cm，重度','水深 10 cm，轻度','水深 35 cm，重度'],'B',
    '先把水位和岸面换到同一基准，130 − 100 = 30 cm。水位涨幅与路面积水深度是两个量，这一处的结果也不能代表整条步道。');
  const expectedSeconds=[90,90,150,240,100,180,150,90,120,180,210,120,90,240,120,120,150,150,150,600];
  const actions=[
    '划定测区','查阅三份资料','统一三图基准','布点与 RTK 量测','设置航线并采集',
    '核查覆盖并完成补拍','匹配控制点并平差','建网、贴图与修模','量测三个检查点并生成报告','完成楼栋和桥梁建档',
    '定位并登记五台设备','核对设备与观测对象','接通观测数据流','清洗与时间对齐各 6 分，共',
    '复核视频特征','按对象和时间融合数据','核查报警、处置并回看记录','核对三窗车速并处置','复核水位并完成警戒和告知'
  ];
  // The tablet and the server share the key. Store only the first confirmed
  // option and, if needed, the successful correction for each decision.
  const coverage=(()=>{
    const sites={
      bank:{name:'滨河步道',problem:'shade',method:'换到可见岸脚的一侧斜拍，选择较均匀的光线'},
      corner:{name:'河东建筑',problem:'occlusion',method:'从两个方向斜拍楼角和相邻立面'},
      glare:{name:'跨河桥及护岸',problem:'glare',method:'避开反光方向，兼顾桥台和护岸'},
    };
    const diagnoses=[['shade','树荫或树冠影响'],['occlusion','建筑立面遮挡'],['glare','水面反光'],['gap','像片没有覆盖']];
    const methods=ids=>[['same','沿原方向、原视角再拍一张'],...ids.map(id=>[id,sites[id].method])];
    function read(bounds,values,previous) {
      const ids=bounds?cityExperiment.coverageCasesForBounds(bounds):[];
      const valid={};
      function choices(id,key,options,answer) {
        const attempts=[];
        for (const source of [previous,values]) {
          const list=source?.[id]?.[key];
          if(!Array.isArray(list))continue;
          for(const value of list.slice(0,2)){
            if(!options.some(([code])=>code===value))continue;
            if(!attempts.length || value===answer)attempts.push(value);
            if(value===answer)return attempts;
          }
        }
        return attempts;
      }
      for(const id of ids) {
        const problem=choices(id,'problem',diagnoses,sites[id].problem);
        if(problem.length)valid[id]={problem,method:problem.at(-1)===sites[id].problem?choices(id,'method',methods(ids),id):[]};
      }
      return valid;
    }
    function phase(id,row) {
      if(row?.problem?.at(-1)!==sites[id].problem)return 0;
      return row.method?.at(-1)===id?2:1;
    }
    function grade(bounds,values,verified) {
      const ids=cityExperiment.coverageCasesForBounds(bounds);
      const answers=read(bounds,values);
      const items=ids.map(id=>{
        const {name,problem}=sites[id],first=answers[id];
        return {id,name,problem:first?.problem[0],method:first?.method[0],correctProblem:problem,correctMethod:id,
          problemCorrect:first?.problem[0]===problem,methodCorrect:first?.method[0]===id};
      });
      const problems=items.filter(item=>item.problemCorrect).length;
      const methods=items.filter(item=>item.methodCorrect).length;
      const complete=ids.length>0 && ids.every(id=>phase(id,answers[id])===2 && verified?.includes(id));
      const points=hits=>hits===0?0:hits===items.length?2:1;
      const score=points(problems)+points(methods)+Number(complete);
      // A fully accurate diagnosis earns the existing knowledge point.
      const theory=Number(points(problems)===2);
      return {id:'coverage',title:'航片核查与补拍',items,problems,methods,complete,
        problemScore:points(problems),methodScore:points(methods),theory,theoryMax:1,practice:score-theory,score,
        scoringModel:'按测区内各点首次确认计分。问题判断、补拍方式各 2 分，各项全对 2 分、部分正确 1 分、全错 0 分。完成全部验收 1 分。'};
    }
    return {sites,diagnoses,methods,read,phase,grade};
  })();
  const cleaning=(()=>{
    const cases=[
      {id:'temperature',name:'温度缺测',correct:'previous',hint:'999 表示没有测到温度。请找同一台探测器此前的有效读数。',
        options:[['zero','把 999 改成 0 ℃'],['previous','用本设备上次有效值补缺并标注'],['other','用另一栋楼此刻的温度代替']]},
      {id:'duplicate',name:'视频帧重复',correct:'first',hint:'核对设备、拍摄时间和帧号。删除副本时要留下原始记录。',
        options:[['first','保留第一次上报的记录，移除副本'],['both','把两条都作为独立画面保留'],['drop','删除这个时刻的全部视频记录']]},
      {id:'time',name:'时间未对齐',correct:'second',hint:'同一秒内的观测要能配对，还要保留原始时间以便查证。',
        options:[['arrival','按数据到达的先后顺序配对'],['round','四舍五入到最近的整秒'],['second','按采样所在秒分组，保留原时间']]},
    ];
    // Keep the first decision and a successful correction, never client scores.
    function read(values,previous) {
      const valid={};
      for(const {id,correct,options} of cases){
        const choices=[];
        for(const source of [previous,values]){
          if(!Array.isArray(source?.[id]))continue;
          for(const value of source[id].slice(0,2)){
            if(choices.includes(correct) || !options.some(([key])=>key===value))continue;
            if(!choices.length || value===correct)choices.push(value);
          }
        }
        if(choices.length) valid[id]=choices;
      }
      return valid;
    }
    function grade(values) {
      const answers=read(values);
      const items=cases.map(({id,name,correct})=>{
        const first=answers[id]?.[0],complete=answers[id]?.includes(correct)??false;
        return {id,name,first,correct,complete,score:Number(first===correct)+4*Number(complete)};
      });
      const theory=items.filter(item=>item.first===item.correct).length;
      const practice=4*items.filter(item=>item.complete).length;
      return {id:'cleaning',title:'数据清洗与时间对齐',items,complete:items.every(item=>item.complete),
        theory,theoryMax:items.length,practice,score:theory+practice,
        scoringModel:'温度补缺、视频帧去重、时间对齐各 5 分。每项首次确认正确得 1 分，完成正确处理得 4 分。'};
    }
    return {cases,read,grade};
  })();
  function read(values, through=19) {
    const valid={};
    for (const q of Object.values(bank)) {
      const answer=values?.[q.step];
      if (q.step<=through && q.options.some(([id])=>id===answer)) valid[q.step]=answer;
    }
    // Read-only compatibility with previously committed quiz answers.
    if(through>=6 && typeof values?.[6]==='string' && /^[A-D]$/.test(values[6]))valid[6]=values[6];
    if(through>11 && typeof values?.[11]==='string' && /^[A-D]$/.test(values[11]))valid[11]=values[11];
    if(through>14 && typeof values?.[14]==='string' && /^[A-D]$/.test(values[14]))valid[14]=values[14];
    return valid;
  }
  const registryPoints=cityScenarios.weights[9]-bank[10].points;
  function mark(n,selected,draft) {
    if(n===6 && selected){
      const theory=Number(selected==='A');
      return {id:'occlusion',title:'影像遮挡与补拍（旧版）',selected,correct:'A',theory,theoryMax:1,
        practice:4,score:4+theory,scoringModel:'旧版已完成记录沿用原评分。补采 4 分，原知识题 1 分。'};
    }
    if(n===11 && selected){
      const theory=Number(selected==='B');
      return {id:'inventory',title:'设备台账（旧版）',selected,correct:'B',theory,theoryMax:1,
        practice:4,score:4+theory,scoringModel:'旧版已完成记录沿用原评分。设备登记 4 分，原知识题 1 分。'};
    }
    if(n===14 && selected){
      const theory=selected==='D'?3:0;
      return {id:'oldCleaning',title:'数据清洗（旧版）',selected,correct:'D',theory,theoryMax:3,
        practice:12,score:12+theory,scoringModel:'旧版已完成记录沿用原评分。清洗和对齐 12 分，原知识题 3 分。'};
    }
    const q=bank[n];
    if (!q) return null;
    const get=key=>q.options.find(([id])=>key===id)?.[1];
    if (!get(selected)) return null;
    const score=selected===q.correct?q.points:0;
    const bindings=n===10 && cityRegistry.normalize(draft?.objectAssets,draft?.bounds);
    const practice=n===10 ? (cityRegistry.complete(bindings)?registryPoints:0) : cityScenarios.weights[n-1]-q.points;
    const rule=n===10?'有效填写并挂接一栋楼和一座桥后得 '+registryPoints+' 分，缺任一类或重复挂接同类不额外计分。'
      :actions[n-1]+' '+practice+' 分。';
    return {id:q.id,title:q.title,selected,choice:get(selected),correct:q.correct,answer:get(q.correct),
      theory:score,theoryMax:q.points,practice,score:practice+score,
      scoringModel:rule+'「'+q.title+'」首次答对得 '+q.points+' 分，答错得 0 分。'};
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
      let grade=mark(n,draft.knowledge?.[n],draft);
      if(n===1 && draft.purposeAnswer?.length)grade=cityExperiment.purposeQuiz.grade(draft.purposeAnswer,true);
      if(n===3 && draft.referenceAnswers?.plane)grade=cityExperiment.referenceQuiz.grade(draft.referenceAnswers,true);
      if(n===6 && draft.coverageAnswers)grade=coverage.grade(draft.bounds,draft.coverageAnswers,draft.tasks?.[6]);
      if(n===14 && (draft.cleaningAnswers || !draft.answers?.[13]))grade=cleaning.grade(draft.cleaningAnswers);
      const report=n===20?reportParts(draft.writtenReport).reduce((a,p)=>a+p.score,0):0;
      const inspection=n===11 && !grade && !draft.tasks?.[11]?.includes('A') ? cityInspection.grade(draft.tasks?.[11]) : null;
      const points=grade?.score??inspection?.score??(n===20?report:n===10 && !draft.answers?.[9]?0:max);
      return {number:n,title,points,max,theory:grade?.theory??0,practice:points-(grade?.theory??0)-report,report,
        questions:grade?.id==='coverage'?grade.items.length*2:grade?.id==='cleaning'?grade.items.length:grade?(n===3?2:1):0,
        ...(grade?.id==='cleaning'?{cleaning:grade}:{}),
        ...(grade?.id==='coverage'?{coverage:grade}:{})};
    });
    const sum=k=>rows.reduce((a,row)=>a+row[k],0);
    return {rows,score:sum('points'),theory:sum('theory'),practice:sum('practice'),report:sum('report'),questions:sum('questions')};
  }
  return {bank,read,mark,coverage,cleaning,registryPoints,reportParts,preview,expectedSeconds};
})();
