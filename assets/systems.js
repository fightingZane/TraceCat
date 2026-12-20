function automaticPaths(){
 const groups=[
 ['供电与保护','先确定能量从哪里来，哪些电压由芯片转换，哪些网络只是相邻的支路。','power usb battery charge battery_guard bank toggle enable boost buck ldo efuse buffer'],
 ['感知与控制','这些器件可能负责读取输入、处理信息，或为主控准备运行条件。','mcu clock angle camera imu setup hall sonic debug'],
 ['存储与通信','按网络查通信的两端。不同接口可能是并行的，协议与方向仍需要程序确认。','can rs485 sd serial i2c spi'],
 ['输出与状态','分开看控制线、供电线和状态指示。只有控制信号，没有完整电流回路，也不能确定负载能工作。','load step driver opto servo led'],
 ['接口与机械结构','检查哪些引脚通到板外、哪些位置仅用来安装。','io pad mount'],
 ['还需要哪些证据？','根据现有连线无法唯一确定用途，先核对器件型号、原理图和同名网络。','']
 ];
 const sets=groups.map(()=>[]);
 mods.forEach((m,i)=>{
  let k=groups.findIndex(g=>g[2].split(' ').includes(m.id.split('-')[0]));
  if(k<0||m.confidence==='待确认')k=groups.length-1;
  sets[k].push(i+1)
 });
 return groups.map((g,i)=>[g[0],g[1],sets[i]]).filter(x=>x[2].length)
}
const terms=[
 ['网络','在设计中应该相连的一组引脚。相同网络可以跨页出现，是否真正连通需要再看布线和实物。'],
 ['稳压','输入或负载有变化时，尽量让输出电压保持在目标附近。'],
 ['升压','先让电感储能，再由开关改变能量传递路径，得到比输入更高的电压。输出功率还要扣除损耗。'],
 ['降压','把较高的输入电压变成较低的输出电压，供给需要不同电压的器件。'],
 ['使能','决定某个功能是否允许运行的控制条件，常写成 EN。有效电平要看具体芯片。'],
 ['反馈','把实际输出的一部分送回控制芯片。芯片比较实测值和目标值，再调整输出。'],
 ['限流','把电流限制在设定范围内。限流、断开输出和点亮故障灯可能是不同条件。'],
 ['上拉','通过电阻把信号接向较高电压，在没有其他器件驱动它时提供默认高电平。'],
 ['光耦','用光传递信号的器件。输入端发光，输出端的感光器件改变导通状态。能否实现电气隔离还要看两边有没有共地。'],
 ['差分','接收端比较两根线的电压差。如果两根线受到相似的干扰，取差值能抵消一部分干扰。'],
 ['SPI','同步串行接口。用时钟协调每一位的收发。MISO 通常把数据送回主机，MOSI 通常把数据从主机送出。'],
 ['I²C','SCL 提供时钟，SDA 传送数据。多台设备可共享两根线，用地址区分。'],
 ['CAN','一种允许多个设备共享总线的通信方式。主控的 TX、RX 经过收发器才变成线缆侧的 CANH、CANL。'],
 ['RS-485','规定信号在电线上怎样传递的电气标准。设备怎样组织一条消息，还要另外约定。'],
 ['时钟','数字电路用来协调操作的周期信号。晶体的标称频率不一定等于主控最终运行的频率。'],
 ['电平','信号相对于参考地的电压。高低的判定门槛由具体芯片决定。'],
 ['脉冲','短暂改变一次电平再恢复。读图能看出信号送到哪里，间隔和宽度还需查看程序或实际波形。'],
 ['分压','把两个电阻串在电源与地之间，取中间点的电压。忽略负载时，中点电压等于供电电压乘以下方电阻占总阻值的比例。']
];
function glossary(m){
 const txt=[m.title,m.purpose,m.how,m.input,m.output,...m.nets].join(' ');
 const matches=terms.filter(t=>txt.includes(t[0]));
 if(!matches.length)return '';
 return '<details class="words"><summary>本节术语 · '+matches.map(t=>t[0]).join(' / ')+'</summary>'+join(matches,([k,v])=>'<p><b>'+k+'</b>　'+v+'</p>')+'</details>'
}
