export const lenses={overview:'Vue d’ensemble',analysis:'Analyser',plan:'Organiser',field:'Sur le terrain'}
const weights={overview:['Metric','KPI','Progress','Chart','Explore','Plot','Table'],analysis:['Explore','Chart','Plot','KPI','Table','Metric'],plan:['Kanban','Calendar','Timeline','Progress','Questionnaire','Form'],field:['GeoMap','Gallery','Calendar','Table']}
function types(nodes){return nodes.flatMap(n=>n.type==='Container'?types(n.items):[n.type,...(n.type==='Table'&&n.view==='map'?['GeoMap']:[])])}
export function arrange(items,lens){
 if(!Object.hasOwn(lenses,lens))return items
 const order=weights[lens]
 const score=item=>Math.min(order.length,...types(item.card.body).map(type=>order.includes(type)?order.indexOf(type):order.length))
 return [...items].sort((a,b)=>score(a)-score(b)||b.at-a.at)
}
