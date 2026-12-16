export const network = import.meta.env.VITE_STELLAR_NETWORK || 'testnet';
export const explorer = (hash:string) => `https://stellar.expert/explorer/${network}/tx/${hash}`;
export const rpcUrl = import.meta.env.VITE_STELLAR_RPC || 'https://soroban-testnet.stellar.org';
