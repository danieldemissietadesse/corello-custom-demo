// Scope is deliberately one drawing revision and one controlled inspection checklist.
// A later checklist supersedes the shift handoff. An operator note cannot sign for Quality.
export function evaluateRelease(docs) {
 const inspection=docs.find(d=>d.id==='inspection-1842')
 const rows=inspection?.pages||[]
 const photo=rows.find(r=>r.locator==='Rows 2–4')
 const sign=rows.find(r=>r.locator==='Row 5')
 const result=(state,text)=>({state,text,citations:[photo,sign].filter(Boolean).map(p=>({id:inspection.id,locator:p.locator}))})
 const uncertain=()=>result('unknown','Evidence is incomplete. Ask the quality desk for the current job, photo record and final sign-off. No release decision is available.')
 const conflict=()=>result('conflict','Records conflict. Keep the lot on hold while the quality desk reconciles the revision, blade-edge photograph and sign-off.')
 if(!photo||!sign||typeof photo.text!=='string'||typeof sign.text!=='string')return uncertain()
 if(rows.length!==2||docs.filter(d=>d.id==='inspection-1842').length!==1)return conflict()
 const drawings=docs.filter(d=>d.id==='drawing-c')
 const travelers=docs.filter(d=>d.id==='traveler-1842')
 if(drawings.length!==1||travelers.length!==1)return uncertain()
 if(!drawings[0].pages?.some(p=>p.text.includes('Revision C is the released drawing for job 1842.'))||
    !travelers[0].pages?.some(p=>p.text.includes('36 IM-042 open impellers in 6061-T6 aluminum to released drawing IM-042 Revision C.')))return conflict()
 if(![photo,sign].every(p=>/^Job 1842, IM-042 Rev C\./i.test(p.text)))return conflict()
 const attached=/close-up is attached\./i.test(photo.text)
 const absent=/close-up is missing\./i.test(photo.text)
 const cleared=/release is signed off by the quality desk\./i.test(sign.text)
 const pending=/release is awaiting sign-off\./i.test(sign.text)
 if((attached&&absent)||(pending&&cleared)||(absent&&cleared))return conflict()
 if(!/Machining and deburring sign-offs are recorded\./i.test(photo.text)||!(attached||absent)||!(pending||cleared))return uncertain()
 if(attached&&cleared){
   if(!/^Job 1842, IM-042 Rev C\. Machining and deburring sign-offs are recorded\. The operation 30 blade-edge close-up is attached\. Reference PH-1842-C\.$/.test(photo.text)||sign.text!=='Job 1842, IM-042 Rev C. Final inspection release is signed off by the quality desk. Reference QA-1842-C.')return uncertain()
   return result('cleared','Final inspection is approved. Quality recorded the blade-edge close-up PH-1842-C and sign-off QA-1842-C. This establishes inspection clearance only. Dispatch is a separate decision.')
 }
 if(attached)return result('pending','Release is on hold. The photo is attached. The quality desk still needs to complete final inspection sign-off.')
 return result('held','Release is on hold. Machining and deburring are signed off. The operation 30 blade-edge close-up is missing. Attach the photo and obtain sign-off from the quality desk.')
}

export const filenames = Object.freeze({
  original:'inspection-1842.csv', pending:'inspection-photo.csv',
  cleared:'inspection-signed.csv', conflict:'inspection-conflict.csv',
  unknown:'inspection-incomplete.csv'
})

// The fixture contract is intentionally narrow. Reject quoted fields, extra rows,
// changed identities and ambiguous state tokens instead of guessing at a release.
export function snapshot(originals, scenario, source){
 const records=structuredClone(originals)
 const d=records.find(r=>r.id==='inspection-1842')
 if(!d || !Object.hasOwn(filenames,scenario)) throw Error('Unknown inspection')
 d.filename=filenames[scenario]
 d.title=scenario==='original'?'Job 1842 · Inspection log':'Job 1842 · Updated inspection'
 d.pages=[]
 if(typeof source!=='string' || source.length>4096 || source.includes('"'))return records
 const [header,...lines]=source.trimEnd().split(/\r?\n/)
 if(header!=='job,part,revision,operation,check,status,evidence,owner' || ![3,4].includes(lines.length))return records
 const [machine,deburr,photo,release]=lines
 if(machine!=='1842,IM-042,C,10,Machining sign-off,Signed off,Traveler operation 10,A. Reed' ||
    deburr!=='1842,IM-042,C,20,Deburring sign-off,Signed off,Traveler operation 20,M. Chen')return records
 const leading='Job 1842, IM-042 Rev C. Machining and deburring sign-offs are recorded. The operation 30 blade-edge close-up is '
 const absent='1842,IM-042,C,30,Blade-edge close-up,Missing,Photo not attached,Quality desk'
 const attached='1842,IM-042,C,30,Blade-edge close-up,Attached,PH-1842-C,Quality desk'
 if(photo===absent || photo===attached){
   d.pages.push({locator:'Rows 2–4',text:leading+(photo===absent?'missing. The quality desk owns this evidence check.':'attached. Reference PH-1842-C.')})
 }
 const final='Job 1842, IM-042 Rev C. Final inspection release is '
 const pending='1842,IM-042,C,30,Final inspection release,Awaiting sign-off,'
 if(release===pending+'Attach blade-edge close-up before release,Quality desk' || release===pending+'Pending quality review,Quality desk'){
   d.pages.push({locator:'Row 5',text:final+'awaiting sign-off. Owner: Quality desk.'})
 }else if(release==='1842,IM-042,C,30,Final inspection release,Signed off,QA-1842-C,Quality desk'){
   d.pages.push({locator:'Row 5',text:final+'signed off by the quality desk. Reference QA-1842-C.'})
 }
 return records
}
