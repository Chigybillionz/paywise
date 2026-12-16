import { getAddress, isConnected } from '@stellar/freighter-api';
export async function connectFreighter():Promise<string> {
 const ready = await isConnected();
 if (!ready.isConnected) throw new Error('Install Freighter to connect a Stellar testnet wallet.');
 const result = await getAddress();
 if (result.error) throw new Error(result.error.message);
 return result.address;
}
