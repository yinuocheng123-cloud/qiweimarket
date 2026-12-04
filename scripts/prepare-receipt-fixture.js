// Extends existing focused service fixtures with the new prepare receipt ledger.
// Analysis rows/counters stay in each original fixture, preserving its assertions.
function withPrepareReceipts(prisma) {
  const original = prisma.wecomSmartReplyResult;
  const receipts = [];
  const matches = (row, where) => Object.entries(where).every(([key,value]) => row[key] === value);
  prisma.wecomSmartReplyResult = {
    ...original,
    findFirst: async args => {
      if (args.where.conversationScope?.startsWith('prepare:')) return receipts.find(row=>matches(row,args.where)) || null;
      const row = await original.findFirst(args);
      return args.where.status && row?.status !== args.where.status ? null : row;
    },
    create: async ({data}) => { const row={id:'prepare-receipt-'+receipts.length,createdAt:new Date(),updatedAt:new Date(),...data};receipts.push(row);return {...row}; },
    update: async ({where,data}) => { const row=receipts.find(row=>matches(row,where));if(!row)throw Error('Unknown receipt');Object.assign(row,data,{updatedAt:new Date()});return {...row}; },
    updateMany: async args => {
      const row=receipts.find(row=>matches(row,args.where));
      if(!row)return original.updateMany(args);
      Object.assign(row,args.data,{updatedAt:new Date()});return {count:1};
    }
  };
  let pending=Promise.resolve();
  prisma.$queryRaw=async()=>[];
  prisma.$transaction=async fn=>{const prior=pending;let release;pending=new Promise(r=>release=r);await prior;try{return await fn(prisma);}finally{release();}};
  return receipts;
}
module.exports={withPrepareReceipts};
