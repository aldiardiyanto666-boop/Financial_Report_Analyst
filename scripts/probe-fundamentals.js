// Uji sementara: sumber fundamental gratis apa yang bisa diakses dari GitHub Actions.
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', Accept: 'application/json,*/*' };
async function get(url, headers = {}) {
  try {
    const r = await fetch(url, { headers: { ...UA, ...headers } });
    const t = await r.text();
    return { status: r.status, text: t, headers: r.headers };
  } catch (e) {
    return { status: 0, text: String(e) };
  }
}
const show = (label, r, n = 2500) => console.log(`\n=== ${label}: HTTP ${r.status}\n${r.text.slice(0, n)}`);
show('CNBC fund BBCA|ASII|BBRI', await get('https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=BBCA-ID%7CASII-ID%7CBBRI-ID&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1'), 6000);
show('CNBC fund ASII (no -ID)', await get('https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=ASII.JK&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1'), 1500);
show('Yahoo v7 quote', await get('https://query1.finance.yahoo.com/v7/finance/quote?symbols=BBCA.JK,ASII.JK'), 1500);
const c = await get('https://fc.yahoo.com/');
const cookie = (c.headers?.get?.('set-cookie') || '').split(';')[0];
const crumb = await get('https://query2.finance.yahoo.com/v1/test/getcrumb', { Cookie: cookie });
show('Yahoo crumb', crumb, 200);
show('Yahoo v7 quote crumb', await get(`https://query2.finance.yahoo.com/v7/finance/quote?symbols=BBCA.JK,ASII.JK&crumb=${encodeURIComponent(crumb.text)}`, { Cookie: cookie }), 4000);
show('Yahoo quoteSummary crumb', await get(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/ASII.JK?modules=defaultKeyStatistics,financialData,summaryDetail,balanceSheetHistory&crumb=${encodeURIComponent(crumb.text)}`, { Cookie: cookie }), 6000);
show('Yahoo timeseries', await get('https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/ASII.JK?type=annualDilutedEPS,annualStockholdersEquity,annualCurrentAssets,annualCurrentLiabilities,annualTotalRevenue,annualNetIncome,annualLongTermDebt,annualOrdinarySharesNumber&period1=1420070400&period2=1800000000'), 4000);
