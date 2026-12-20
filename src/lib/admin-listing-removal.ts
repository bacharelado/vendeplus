export function confirmAdminListingRemoval(listing:{title:string;seller:string},confirm:(message:string)=>boolean=(message)=>window.confirm(message)){
 return confirm('Remover “'+listing.title+'” (vendedor: '+listing.seller+')?\n\nO anúncio sai da vitrine na hora; a foto fica guardada e dá pra restaurar.');
}
