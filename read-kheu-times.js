// Reads the official prayer times from the KHEU website.
// Open https://www.mora.gov.bn/ in a browser, press F12, choose Console,
// paste this and press Enter.
(async () => {
  // 1. The page holds a key that the table needs. It changes over time.
  const page = await (await fetch('https://www.mora.gov.bn/')).text();
  const key = page.match(/table_id=1249\\u0026ninja_public_embed=(\w+)/)[1];

  // 2. Ask for the newest 31 days of table 1249, "Waktu Solat"
  const query = new URLSearchParams({
    action: 'ninja_tables_dt_public',
    table_id: 1249,
    ninja_public_embed: key,
    draw: 1,
    start: 0,      // 0 = newest row
    length: 31,    // how many days
    'columns[0][data]': 'date',
    'columns[0][orderable]': true,
    'order[0][column]': 0,
    'order[0][dir]': 'desc'
  });
  const url = 'https://www.mora.gov.bn/wp-admin/admin-ajax.php?' + query;
  const result = await (await fetch(url)).json();

  // 3. Show them. These are for Brunei-Muara and Temburong.
  //    The website adds 1 minute for Tutong and 3 minutes for Belait.
  console.table(result.data.map(({ date, tarikh, imsak, suboh, syuruk, doha, zohor, asar, maghrib, isyak }) =>
    ({ date, tarikh, imsak, suboh, syuruk, doha, zohor, asar, maghrib, isyak })));
})();
