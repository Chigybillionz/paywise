import { getNetwork, isConnected, requestAccess, signTransaction } from '@stellar/freighter-api';
import { Networks } from '@stellar/stellar-sdk';

export type FreighterConnection = {
 address: string;
 network: string;
 isTestnet: boolean;
 networkError?: string;
};

export async function connectFreighter():Promise<FreighterConnection> {
 const ready = await isConnected();
 if (ready.error) throw new Error(ready.error.message);
 if (!ready.isConnected) throw new Error('Freighter is not available in this browser. Check that the extension is enabled for this site.');
 const access = await requestAccess();
 if (access.error) throw new Error(access.error.message);
 const address = access.address.trim();
 if (!address) throw new Error('Freighter returned no public address. Approve PayWise in the wallet popup, then try again.');

 const currentNetwork = await getNetwork();
 if (currentNetwork.error) {
  return { address, network: '', isTestnet: false, networkError: currentNetwork.error.message };
 }
 return {
  address,
  network: currentNetwork.network,
  isTestnet: currentNetwork.networkPassphrase === Networks.TESTNET,
 };
}

export async function signWithFreighter(transactionXdr: string, address?: string): Promise<string> {
 const ready = await isConnected();
 if (ready.error) throw new Error(ready.error.message);
 if (!ready.isConnected) throw new Error('Freighter is not available in this browser.');
 const currentNetwork = await getNetwork();
 if (currentNetwork.error) throw new Error(currentNetwork.error.message);
 if (currentNetwork.networkPassphrase !== Networks.TESTNET) {
  throw new Error('Switch Freighter to Stellar Testnet before signing.');
 }
 const signed = await signTransaction(transactionXdr, {
  networkPassphrase: Networks.TESTNET,
  address,
 });
 if (signed.error) throw new Error(signed.error.message);
 if (!signed.signedTxXdr) throw new Error('Freighter did not return a signed transaction.');
 return signed.signedTxXdr;
}
