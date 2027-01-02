// Resolve the order on the server before reading provider credentials. A store
// slug, incoming seller ID or cached entitlement cannot authorize a checkout.
export async function verifyOrderBusiness(client,orderId,namespace){
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
 if(!uuid.test(orderId)||!uuid.test(namespace))throw Error('Invalid order identity')
 const {data,error}=await client.rpc('cs_order_business_v1',{order_key:orderId})
 if(error||!uuid.test(data?.id)||data.namespace!==namespace||
    !Number.isSafeInteger(data.generation)||data.generation<1)throw Error('Order business unavailable')
 return data.id
}
