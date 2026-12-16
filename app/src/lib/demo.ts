export type Member = { name:string; initials:string; address:string; paid:boolean; score:number; color:string };
export type Entry = { type:'Contribution'|'Payout'; name:string; amount:string; date:string; hash:string };
export const demoMembers:Member[] = [
 {name:'Mama Ngozi',initials:'MN',address:'GCH...7K2P',paid:true,score:98,color:'coral'},
 {name:'Chiamaka O.',initials:'CO',address:'GCB...4M9R',paid:true,score:100,color:'lilac'},
 {name:'Tunde A.',initials:'TA',address:'GDA...8W3L',paid:true,score:96,color:'blue'},
 {name:'You',initials:'YO',address:'Connect wallet',paid:false,score:100,color:'gold'},
];
export const demoLedger:Entry[] = [
 {type:'Contribution',name:'Tunde A.',amount:'+10 XLM',date:'Today, 9:41 AM',hash:'a7c3...9e21'},
 {type:'Contribution',name:'Chiamaka O.',amount:'+10 XLM',date:'Today, 9:32 AM',hash:'4b82...1f0d'},
 {type:'Contribution',name:'Mama Ngozi',amount:'+10 XLM',date:'Today, 9:18 AM',hash:'d0a1...7c54'},
];
