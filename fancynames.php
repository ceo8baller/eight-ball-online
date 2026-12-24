<?php
/**
 * 8Ballers Fancy Names (forum plugin)
 * Members can pick a display name with fancy letters, symbols and emojis: User CP > Edit Profile > Display name.
 * Their real username stays the same: it is what they log in with. Only staff (Mod CP access) can see it, on the member's profile
 * page and by holding the mouse over the name.
 * Goes in the forum folder: inc/plugins/fancynames.php. Then Admin CP > Configuration > Plugins > Install & Activate.
 * Staff with Mod CP access can remove a bad name from the member's profile page.
 */
if (!defined('IN_MYBB'))
{
	die('This file cannot be opened directly.');
}

define('FANCYNAMES_MIN', 2);
define('FANCYNAMES_MAX', 20);

$plugins->add_hook('pre_output_page', 'fancynames_page');
$plugins->add_hook('postbit', 'fancynames_post');
$plugins->add_hook('postbit_prev', 'fancynames_post');
$plugins->add_hook('postbit_pm', 'fancynames_post');
$plugins->add_hook('usercp_profile_end', 'fancynames_field');
$plugins->add_hook('usercp_do_profile_start', 'fancynames_save');
$plugins->add_hook('member_profile_start', 'fancynames_remove');
$plugins->add_hook('member_profile_end', 'fancynames_profile');

function fancynames_info()
{
	return array(
		'name' => '8Ballers Fancy Names',
		'description' => 'Members can choose a display name with fancy letters, symbols and emojis (User CP &gt; Edit Profile).',
		'website' => 'https://8ballers.org/', 'author' => '8Ballers.org', 'authorsite' => 'https://8ballers.org/',
		'version' => '1.4', 'codename' => 'fancynames', 'compatibility' => '18*'
	);
}
function fancynames_is_installed()
{
	global $db;
	return $db->field_exists('fancyname', 'users');
}
function fancynames_install()
{
	global $db;
	if (!$db->field_exists('fancyname', 'users'))
	{
		$db->add_column('users', 'fancyname', "varchar(600) NOT NULL default ''");
	}
}
function fancynames_uninstall()
{
	global $db;
	if ($db->field_exists('fancyname', 'users'))
	{
		$db->drop_column('users', 'fancyname');
	}
}
function fancynames_activate() { }
function fancynames_deactivate() { }

// ---------- Reading and checking names (the same rules as the game) ----------
// Lookalike letters and the normal letter each one stands for
function fancynames_map()
{
	static $map = null;
	if ($map !== null)
	{
		return $map;
	}
	$map = array();
	foreach (array(
		'0' => '⁰₀⓪⓾⓿❿➉➓０𜳰𝟎𝟘𝟢𝟬𝟶🯰',
		'1' => '¹₁①⓵❶➀➊１𜳱𝟏𝟙𝟣𝟭𝟷🯱',
		'2' => '²₂②⓶❷➁➋２𜳲𝟐𝟚𝟤𝟮𝟸🯲',
		'3' => '³₃③⓷❸➂➌３𜳳𝟑𝟛𝟥𝟯𝟹🯳',
		'4' => '⁴₄④⓸❹➃➍４𜳴𝟒𝟜𝟦𝟰𝟺🯴',
		'5' => '⁵₅⑤⓹❺➄➎５𜳵𝟓𝟝𝟧𝟱𝟻🯵',
		'6' => '⁶₆⑥⓺❻➅➏６𜳶𝟔𝟞𝟨𝟲𝟼🯶',
		'7' => '⁷₇⑦⓻❼➆➐７𜳷𝟕𝟟𝟩𝟳𝟽🯷',
		'8' => '⁸₈⑧⓼❽➇➑８𜳸𝟖𝟠𝟪𝟴𝟾🯸',
		'9' => '⁹₉⑨⓽❾➈➒９𜳹𝟗𝟡𝟫𝟵𝟿🯹',
		'a' => 'ªÀÁÂÃÄÅàáâãäåĀāĂăĄąǍǎǞǟǠǡǺǻȀȁȂȃȦȧɐɑΆΑΛάαλАаӐӑӒӓคᎪᗩᴀᴬᵃᵄᵅḀḁẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặἀἁἂἃἄἅἆἇἈἉἊἋἌἍἎἏὰάᾀᾁᾂᾃᾄᾅᾆᾇᾈᾉᾊᾋᾌᾍᾎᾏᾰᾱᾲᾳᾴᾶᾷᾸᾹᾺΆᾼₐ₳ÅⒶⓐⱭⱯꭺＡａ𜳖𝐀𝐚𝐴𝑎𝑨𝒂𝒜𝒶𝓐𝓪𝔄𝔞𝔸𝕒𝕬𝖆𝖠𝖺𝗔𝗮𝘈𝘢𝘼𝙖𝙰𝚊𝚨𝚲𝛂𝛌𝛢𝛬𝛼𝜆𝜜𝜦𝜶𝝀𝝖𝝠𝝰𝝺𝞐𝞚𝞪𝞴𞀰𞁑🄰🅐🅰',
		'b' => 'ßƀƁɃɓʙΒβϐВЪЬвъь฿๒ႦᏴᏼᗷᴮᵇᵝᵦḂḃḄḅḆḇẞℬⒷⓑⴆꚜꚝＢｂ𐞄𐞅𜳗𝐁𝐛𝐵𝑏𝑩𝒃𝒷𝓑𝓫𝔅𝔟𝔹𝕓𝕭𝖇𝖡𝖻𝗕𝗯𝘉𝘣𝘽𝙗𝙱𝚋𝚩𝛃𝛣𝛽𝜝𝜷𝝗𝝱𝞑𝞫𞀲𞁓𞁥🄱🅑🅱',
		'c' => '¢©ÇçĆćĈĉĊċČčƆƇƈɔςϲСсᏟᑕᴄᵓᶜḈḉ₵ℂℭⅭⅽⒸⓒꟲꮯＣｃ￠𜳘𝐂𝐜𝐶𝑐𝑪𝒄𝒞𝒸𝓒𝓬𝔠𝕔𝕮𝖈𝖢𝖼𝗖𝗰𝘊𝘤𝘾𝙘𝙲𝚌𝛓𝜍𝝇𝞁𝞻𞀿𞁞🄫🄲🅒🅲',
		'd' => 'ÐðĎďĐđƊɗԀԁԂԃ๔ᎠᗪᴅᴰᵈᶞḊḋḌḍḎḏḐḑḒḓⅅⅆⅮⅾ∂ⒹⓓꭰＤｄ𐞌𜳙𝐃𝐝𝐷𝑑𝑫𝒅𝒟𝒹𝓓𝓭𝔇𝔡𝔻𝕕𝕯𝖉𝖣𝖽𝗗𝗱𝘋𝘥𝘿𝙙𝙳𝚍𝛛𝜕𝝏𝞉𝟃🄳🅓🅳',
		'e' => 'ÈÉÊËèéêëĒēĔĕĖėĘęĚěƎƏƐǝȄȅȆȇȨȩɆɇɘəɛΈΕΞΣέεξϵЀЁЄЕЭеэѐёєҼҽӖӗӬӭᎬᴇᴱᴲᵉᵊᵋḔḕḖḗḘḙḚḛḜḝẸẹẺẻẼẽẾếỀềỂểỄễỆệἐἑἒἓἔἕἘἙἚἛἜἝὲέῈΈₑₔ€ℇℯℰⅇⒺⓔꭼＥｅ𐞎𜳚𝐄𝐞𝐸𝑒𝑬𝒆𝓔𝓮𝔈𝔢𝔼𝕖𝕰𝖊𝖤𝖾𝗘𝗲𝘌𝘦𝙀𝙚𝙴𝚎𝚬𝚵𝛆𝛏𝛜𝛦𝛯𝜀𝜉𝜖𝜠𝜩𝜺𝝃𝝐𝝚𝝣𝝴𝝽𝞊𝞔𝞝𝞮𝞷𝟄𞀵𞁈𞁖🄴🅔🅴',
		'f' => 'ŦŧƑƒɟʄϜϝҒғᖴᶠᶡḞḟ₣ℱⒻⓕꜰꟳＦｆ𐞘𜳛𝐅𝐟𝐹𝑓𝑭𝒇𝒻𝓕𝓯𝔉𝔣𝔽𝕗𝕱𝖋𝖥𝖿𝗙𝗳𝘍𝘧𝙁𝙛𝙵𝚏𝟊𝟋🄵🅕🅵',
		'g' => 'ĜĝĞğĠġĢģƂƃƓǤǥǦǧǴǵɠɡɢԌԍᎶᘜᴳᵍᶢḠḡ₲ℊⒼⓖꞬꮆＧｇ𐞒𐞓𜳜𝐆𝐠𝐺𝑔𝑮𝒈𝒢𝓖𝓰𝔊𝔤𝔾𝕘𝕲𝖌𝖦𝗀𝗚𝗴𝘎𝘨𝙂𝙜𝙶𝚐🄶🅖🅶',
		'h' => 'ĤĥĦħȞȟɥɦʜʰʱЂНнђҺһԊԋᎻᕼᴴᵸᶣḢḣḤḥḦḧḨḩḪḫẖₕℋℌℍℎℏⒽⓗⱧⱨꞍꞪꟸꮋＨｈ𐞕𐞖𜳝𝐇𝐡𝐻𝑯𝒉𝒽𝓗𝓱𝔥𝕙𝕳𝖍𝖧𝗁𝗛𝗵𝘏𝘩𝙃𝙝𝙷𝚑🄷🅗🅷',
		'i' => '¡ÌÍÎÏìíîïĨĩĪīĬĭĮįİıƗǏǐȈȉȊȋɨɪΊΐΙΪίιϊІЇіїเᎥᴉᴵᵢᶤᶦḬḭḮḯỈỉỊịἰἱἲἳἴἵἶἷἸἹἺἻἼἽἾἿὶίιῐῑῒΐῖῗῘῙῚΊⁱℐℑℹⅈⅠⅰⒾⓘꞮꭵＩｉ𜳞𝐈𝐢𝐼𝑖𝑰𝒊𝒾𝓘𝓲𝔦𝕀𝕚𝕴𝖎𝖨𝗂𝗜𝗶𝘐𝘪𝙄𝙞𝙸𝚒𝚤𝚰𝛊𝛪𝜄𝜤𝜾𝝞𝝸𝞘𝞲𞁌𞁨🄸🅘🅸',
		'j' => 'ĴĵǰɈɉɾʝʲЈјנวᎫᒍᴊᴶᶨⅉⒿⓙⱼꞲꭻנּＪｊ𐞩𜳟𝐉𝐣𝐽𝑗𝑱𝒋𝒥𝒿𝓙𝓳𝔍𝔧𝕁𝕛𝕵𝖏𝖩𝗃𝗝𝗷𝘑𝘫𝙅𝙟𝙹𝚓𞁍🄹🅙🅹',
		'k' => 'ĶķƘƙǨǩʞΚκϰЌКкќҠҡӃӄᏦᛕᴋᴷᵏḰḱḲḳḴḵₖ₭KⓀⓚⱩⱪꞰꮶＫｋ𜳠𝐊𝐤𝐾𝑘𝑲𝒌𝒦𝓀𝓚𝓴𝔎𝔨𝕂𝕜𝕶𝖐𝖪𝗄𝗞𝗸𝘒𝘬𝙆𝙠𝙺𝚔𝚱𝛋𝛞𝛫𝜅𝜘𝜥𝜿𝝒𝝟𝝹𝞌𝞙𝞳𝟆𞀹𞁚🄺🅚🅺',
		'l' => 'ĹĺĻļĽľŁłƖɩɫɭʅʟˡӀӏןᏞᒪᴸᶥᶩᶫḶḷḸḹḺḻḼḽₗ₤ℒℓⅬⅼⓁⓛⱠⱡⱢꭞꮮＬｌ𜳡𝐋𝐥𝐿𝑙𝑳𝒍𝓁𝓛𝓵𝔏𝔩𝕃𝕝𝕷𝖑𝖫𝗅𝗟𝗹𝘓𝘭𝙇𝙡𝙻𝚕𞁐🄻🅛🅻',
		'm' => 'ƜɯɱМм๓ᎷᗰᴍᴹᵐᵚᶬḾḿṀṁṂṃₘ₥ℳⅯⅿⓂⓜⱮꮇＭｍ𜳢𝐌𝐦𝑀𝑚𝑴𝒎𝓂𝓜𝓶𝔐𝔪𝕄𝕞𝕸𝖒𝖬𝗆𝗠𝗺𝘔𝘮𝙈𝙢𝙼𝚖𞀻🄼🅜🅼',
		'n' => 'ÑñŃńŅņŇňŊŋƝǸǹɲɳɴΉΗήηЍИЙЛПийлпѝӢӣӤӥՌռภᑎᴺᵑᶮᶯᶰṄṅṆṇṈṉṊṋἠἡἢἣἤἥἦἧἨἩἪἫἬἭἮἯὴήᾐᾑᾒᾓᾔᾕᾖᾗᾘᾙᾚᾛᾜᾝᾞᾟῂῃῄῆῇῊΉῌⁿₙ₦ℕⓃⓝＮｎ𜳣𝐍𝐧𝑁𝑛𝑵𝒏𝒩𝓃𝓝𝓷𝔑𝔫𝕟𝕹𝖓𝖭𝗇𝗡𝗻𝘕𝘯𝙉𝙣𝙽𝚗𝚮𝛈𝛨𝜂𝜢𝜼𝝜𝝶𝞖𝞰𞀸𞀺𞀽𞁙𞁛𞁝🄽🅝🅽',
		'o' => 'ºÒÓÔÕÖØòóôõöøŌōŎŏŐőƠơǑǒǪǬǭǾǿȌȍȎȏȪȫȬȭȮȯȰȱΌΘΟθοσόϑϴϹОоӦӧՕօ๏ᴏᴼᵒᶿṌṍṎṏṐṑṒṓỌọỎỏỐốỒồỔổỖỗỘộỚớỜờỞởỠỡỢợὀὁὂὃὄὅὈὉὊὋὌὍὸόῸΌₒℴ⊙Ⓞⓞ○◯Ｏｏ￮𐞢𜳤𝐎𝐨𝑂𝑜𝑶𝒐𝒪𝓞𝓸𝔒𝔬𝕆𝕠𝕺𝖔𝖮𝗈𝗢𝗼𝘖𝘰𝙊𝙤𝙾𝚘𝚯𝚶𝚹𝚺𝛉𝛐𝛔𝛝𝛩𝛰𝛳𝛴𝜃𝜊𝜎𝜗𝜣𝜪𝜭𝜮𝜽𝝄𝝈𝝑𝝝𝝤𝝧𝝨𝝷𝝾𝞂𝞋𝞗𝞞𝞡𝞢𝞱𝞸𝞼𝟅𞀼𞁜🄾🅞🅾',
		'p' => 'ÞþƤƥΡρϱРрקᎮᏢᑭᴘᴾᵖᵨṔṕṖṗῤῥῬₚ₱ℙⓅⓟꭾꮲקּＰｐ𜳥𝐏𝐩𝑃𝑝𝑷𝒑𝒫𝓅𝓟𝓹𝔓𝔭𝕡𝕻𝖕𝖯𝗉𝗣𝗽𝘗𝘱𝙋𝙥𝙿𝚙𝚸𝛒𝛠𝛲𝜌𝜚𝜬𝝆𝝔𝝦𝞀𝞎𝞠𝞺𝟈𞀾🄿🅟🅿',
		'q' => 'ǫɊɋϘϙԚԛԶզᑫℚⓆⓠꟴＱｑ𐞥𜳦𝐐𝐪𝑄𝑞𝑸𝒒𝒬𝓆𝓠𝓺𝔔𝔮𝕢𝕼𝖖𝖰𝗊𝗤𝗾𝘘𝘲𝙌𝙦𝚀𝚚🅀🅠🆀',
		'r' => '®ŔŕŖŗŘřƦȐȑȒȓɹɼɽʀʳʴЃГЯгяѓᏒᖇᴿᵣṘṙṚṛṜṝṞṟℛℜℝⓇⓡⱤꮢＲｒ𐞨𐞪𜳧𝐑𝐫𝑅𝑟𝑹𝒓𝓇𝓡𝓻𝔯𝕣𝕽𝖗𝖱𝗋𝗥𝗿𝘙𝘳𝙍𝙧𝚁𝚛𞀳𞁔🄬🅁🅡🆁',
		's' => '§ŚśŜŝŞşŠšſƧƨȘșʂˢЅѕรᏚᔕᶳṠṡṢṣṤṥṦṧṨṩẛₛ₴ⓈⓢꜱꟅ꟱ꮪＳｓ𜳨𝐒𝐬𝑆𝑠𝑺𝒔𝒮𝓈𝓢𝓼𝔖𝔰𝕊𝕤𝕾𝖘𝖲𝗌𝗦𝘀𝘚𝘴𝙎𝙨𝚂𝚜𞁩🅂🅢🆂',
		't' => 'ŢţŤťƚƬƭȚțȽʇΤτТтՇշᎢᴛᵀᵗṪṫṬṭṮṯṰṱẗ†ₜ₮⊤ⓉⓣꞱꭲＴｔ𜳩𝐓𝐭𝑇𝑡𝑻𝒕𝒯𝓉𝓣𝓽𝔗𝔱𝕋𝕥𝕿𝖙𝖳𝗍𝗧𝘁𝘛𝘵𝙏𝙩𝚃𝚝𝚻𝛕𝛵𝜏𝜯𝝉𝝩𝞃𝞣𝞽𞁀🅃🅣🆃',
		'u' => 'µÙÚÛÜùúûüŨũŪūŬŭŮůŰűŲųƯưƱǓǔǕǖǗǘǙǚǛǜȔȕȖȗɄʉʊΎΜΥΫΰμυϋύϒϓϔЦцՄմยᑌᴜᵁᵘᵤᶶᶷᶸṲṳṴṵṶṷṸṹṺṻỤụỦủỨứỪừỬửỮữỰựὐὑὒὓὔὕὖὗὙὛὝὟὺύῠῡῢΰῦῧῨῩῪΎⓊⓤＵｕ𜳪𝐔𝐮𝑈𝑢𝑼𝒖𝒰𝓊𝓤𝓾𝔘𝔲𝕌𝕦𝖀𝖚𝖴𝗎𝗨𝘂𝘜𝘶𝙐𝙪𝚄𝚞𝚳𝚼𝛍𝛖𝛭𝛶𝜇𝜐𝜧𝜰𝝁𝝊𝝡𝝪𝝻𝞄𝞛𝞤𝞵𝞾𞁄𞁢🅄🅤🆄',
		'v' => 'ƲɅʋʌΝνѴѵѶѷ۷ᏙᐯᴠᵛᵥᶹᶺṼṽṾṿⅤⅴ√ⓋⓥⱽꮩＶｖ𜳫𝐕𝐯𝑉𝑣𝑽𝒗𝒱𝓋𝓥𝓿𝔙𝔳𝕍𝕧𝖁𝖛𝖵𝗏𝗩𝘃𝘝𝘷𝙑𝙫𝚅𝚟𝚴𝛎𝛮𝜈𝜨𝝂𝝢𝝼𝞜𝞶🅅🅥🆅',
		'w' => 'ŴŵʍʷΏΩωώШЩшщѠѡԜԝฬᎳᗯᴡᵂẀẁẂẃẄẅẆẇẈẉẘὠὡὢὣὤὥὦὧὨὩὪὫὬὭὮὯὼώᾠᾡᾢᾣᾤᾥᾦᾧᾨᾩᾪᾫᾬᾭᾮᾯῲῳῴῶῷῺΏῼ₩ΩⓌⓦꭩꮃＷｗ￦𜳬𝐖𝐰𝑊𝑤𝑾𝒘𝒲𝓌𝓦𝔀𝔚𝔴𝕎𝕨𝖂𝖜𝖶𝗐𝗪𝘄𝘞𝘸𝙒𝙬𝚆𝚠𝛀𝛚𝛺𝜔𝜴𝝎𝝮𝞈𝞨𝟂𞁆𞁤🅆🅦🆆',
		'x' => '×ˣΧχХхҲҳӾӿא᙭ᵡᵪẊẋẌẍₓℵⅩⅹⓍⓧﬡאַאָאּＸｘ𜳭𝐗𝐱𝑋𝑥𝑿𝒙𝒳𝓍𝓧𝔁𝔛𝔵𝕏𝕩𝖃𝖝𝖷𝗑𝗫𝘅𝘟𝘹𝙓𝙭𝚇𝚡𝚾𝛘𝛸𝜒𝜲𝝌𝝬𝞆𝞦𝟀𞁃𞁡🅇🅧🆇',
		'y' => '¥ÝýÿŶŷŸȲȳɎɏʎʏʸΓγЎУуўӮӯӰӱӲӳץყᲧᵞᵧẎẏẙỲỳỴỵỶỷỸỹℽℾⓎⓨＹｙ￥𐞠𐞲𜳮𝐘𝐲𝑌𝑦𝒀𝒚𝒴𝓎𝓨𝔂𝔜𝔶𝕐𝕪𝖄𝖞𝖸𝗒𝗬𝘆𝘠𝘺𝙔𝙮𝚈𝚢𝚪𝛄𝛤𝛾𝜞𝜸𝝘𝝲𝞒𝞬𞁁𞁟🅈🅨🆈',
		'z' => 'ŹźŻżŽžƵƶƷǮǯȤȥʐʑʒՉչᏃᘔᴢᶻᶼᶽᶾẐẑẒẓẔẕℤℨⓏⓩⱫⱬꮓＺｚ𜳯𝐙𝐳𝑍𝑧𝒁𝒛𝒵𝓏𝓩𝔃𝔷𝕫𝖅𝖟𝖹𝗓𝗭𝘇𝘡𝘻𝙕𝙯𝚉𝚣🅉🅩🆉',
	) as $to => $list)
	{
		foreach (preg_split('//u', $list, -1, PREG_SPLIT_NO_EMPTY) as $c)
		{
			$map[$c] = (string)$to;
		}
	}
	return $map;
}
function fancynames_clean($s)
{
	$s = (string)$s;
	if (strlen($s) > 1200 || !preg_match('//u', $s))
	{
		return '';
	}
	$s = preg_replace('~[\p{Cc}\p{Zl}\p{Zp}]~u', ' ', $s);
	$s = preg_replace('~(?<=[\x{2190}-\x{2BFF}\x{FE0F}\x{1F000}-\x{1FAFF}])\x{200D}(?=[\x{2190}-\x{2BFF}\x{1F000}-\x{1FAFF}])~u', "\x01", $s); // joins inside emojis
	$s = preg_replace('~[\p{Cf}\p{Co}\x{115F}\x{1160}\x{3164}\x{FFA0}\x{2800}\x{FFFC}\x{FFFD}\x{FDFD}\x{2E3A}\x{2E3B}\x{12000}-\x{1254F}\x{0BF0}-\x{0BFA}]~u', '', $s);
	$s = str_replace("\x01", "\xE2\x80\x8D", $s);
	$s = preg_replace('~(\p{M}{2})\p{M}+~u', '$1', $s);
	return preg_replace('~^\p{M}+~u', '', trim(preg_replace('~\s+~u', ' ', $s)));
}
function fancynames_fold($s, $flags = false)
{
	if (!preg_match('~[ɐǝɟɥʞɹʇʎ]~u', $s))
	{
		$s = strtr($s, array('ɯ' => 'w', 'ɾ' => 'r')); // curvy writing, not upside down
	}
	else
	{
		$s = strtr($s, 'nubqdp', 'unqbpd'); // upside down, n is a turned u and so on
	}
	$s = preg_replace_callback('~[\x{1F1E6}-\x{1F1FF}]~u', function ($m) use ($flags)
	{
		return $flags ? chr(97 + ord(substr($m[0], 3)) - 0xA6) : '';
	}, $s);
	$s = strtr(preg_replace('~[\p{M}\p{Cf}]~u', '', strtr($s, fancynames_map())), fancynames_map());
	return function_exists('mb_strtolower') ? mb_strtolower($s, 'UTF-8') : strtolower($s);
}
function fancynames_tight($s, $loose = false)
{
	$t = preg_replace('~[^\p{L}\p{N}]+~u', '', fancynames_fold($s));
	if (preg_match('~[ɐǝɟɥʞɹʇʎ]~u', $s))
	{
		$t = implode('', array_reverse(preg_split('//u', $t, -1, PREG_SPLIT_NO_EMPTY))); // upside-down writing reads backwards
	}
	return $loose ? strtr(str_replace(array('vv', 'rn'), array('w', 'm'), $t), '01i34578', 'olleastb') : $t;
}
function fancynames_reads($s)
{
	$out = array();
	foreach (array(false, true) as $flags)
	{
		$t = trim(preg_replace('~[^\p{L}\p{N}]+~u', ' ', fancynames_fold($s, $flags)));
		$out[] = preg_replace_callback('~(?<![\p{L}\p{N}])(?:[\p{L}\p{N}] )+[\p{L}\p{N}](?![\p{L}\p{N}])~u', function ($m)
		{
			return str_replace(' ', '', $m[0]);
		}, $t);
	}
	if (preg_match('~[ɐǝɟɥʞɹʇʎ]~u', $s))
	{
		$out[] = implode('', array_reverse(preg_split('//u', $out[0], -1, PREG_SPLIT_NO_EMPTY)));
	}
	$out[] = fancynames_tight($s, true);
	return $out;
}
// Returns why a name is not allowed, or an empty text
function fancynames_problem($name, $user)
{
	global $db, $cache;
	$len = preg_match_all('~\X~u', $name);
	if ($len < FANCYNAMES_MIN || $len > FANCYNAMES_MAX || strlen(fancynames_html($name)) > 600)
	{
		return 'Display names must be '.FANCYNAMES_MIN.' to '.FANCYNAMES_MAX.' characters.';
	}
	if (!preg_match('~[\p{L}\p{N}\p{S}]~u', $name))
	{
		return 'Your display name needs at least one letter, number or symbol.';
	}
	$reads = fancynames_reads($name);
	$groups = array();
	foreach ((array)$cache->read('usergroups') as $g)
	{
		if (!empty($g['cancp']) || !empty($g['canmodcp']) || !empty($g['issupermod']))
		{
			$groups[] = (int)$g['gid'];
		}
	}
	require_once MYBB_ROOT.'inc/class_parser.php';
	$parser = new postParser;
	$staff = in_array((int)$user['usergroup'], $groups);
	foreach ($reads as $r)
	{
		if (!$staff && preg_match('~(?<!b)adm[il]n|moderator|staff|owner|8ballers~', $r))
		{
			return 'That name is reserved for staff.';
		}
		if ($parser->parse_badwords($r) !== $r)
		{
			return 'That name contains a word that is not allowed.';
		}
	}
	$tight = fancynames_tight($name);
	if ($tight !== '')
	{
		$q = $db->simple_select('users', 'uid', "uid<>'".(int)$user['uid']."' AND LOWER(REPLACE(REPLACE(username, ' ', ''), '_', ''))='".$db->escape_string(fancynames_safe($tight))."'", array('limit' => 1));
		if ($db->num_rows($q))
		{
			return 'That name is another member\'s username.';
		}
	}
	$loose = fancynames_tight($name, true);
	if (!$staff && $loose !== '' && $groups)
	{
		$q = $db->simple_select('users', 'uid, username, fancyname', "uid<>'".(int)$user['uid']."' AND usergroup IN (".implode(',', $groups).')');
		while ($x = $db->fetch_array($q))
		{
			if ($loose === fancynames_tight($x['username'], true) || ($x['fancyname'] !== '' && $loose === fancynames_tight(html_entity_decode($x['fancyname'], ENT_QUOTES, 'UTF-8'), true)))
			{
				return 'That name looks too much like a member of staff.';
			}
		}
	}
	return '';
}
// Some forum databases cannot search for emojis: those never match a username anyway
function fancynames_safe($s)
{
	return preg_replace('~[\x{10000}-\x{10FFFF}]~u', '?', $s);
}
// The name as safe page text. Everything unusual is written as a number code, so any database can keep it.
function fancynames_html($name)
{
	return preg_replace_callback('~[^\x20-\x7E]~u', function ($m)
	{
		$b = array_values(unpack('C*', $m[0]));
		$n = count($b);
		$c = $n === 1 ? $b[0] : ($n === 2 ? ($b[0] & 31) : ($n === 3 ? ($b[0] & 15) : ($b[0] & 7)));
		for ($i = 1; $i < $n; $i++)
		{
			$c = $c * 64 + ($b[$i] & 63);
		}
		return '&#'.$c.';';
	}, htmlspecialchars($name, ENT_QUOTES, 'UTF-8'));
}

// ---------- Showing the names ----------
// Who may see the real username behind a display name
function fancynames_staff()
{
	global $mybb;
	return isset($mybb->usergroup['canmodcp']) && (int)$mybb->usergroup['canmodcp'] === 1;
}
// "Livewire Wrote:" above a quote shows the display name too
function fancynames_quotes($html)
{
	global $db, $lang;
	static $names = array();
	if (fancynames_staff() || empty($lang->wrote) || strpos($html, '<cite>') === false)
	{
		return $html;
	}
	$find = '~(<cite>\s*(?:<span>[^<]*</span>)?\s*)([^<>]{1,200}?)(\s+'.preg_quote($lang->wrote, '~').')~';
	if (!preg_match_all($find, $html, $m))
	{
		return $html;
	}
	$ask = array();
	foreach (array_slice(array_unique($m[2]), 0, 100) as $n)
	{
		if (!isset($names[$n]))
		{
			$names[$n] = '';
			$ask[] = "'".$db->escape_string(my_strtolower(html_entity_decode($n, ENT_QUOTES, 'UTF-8')))."'";
		}
	}
	if ($ask)
	{
		$q = $db->simple_select('users', 'username, fancyname', "fancyname<>'' AND LOWER(username) IN (".implode(',', $ask).')');
		while ($u = $db->fetch_array($q))
		{
			foreach ($names as $n => $f)
			{
				if (my_strtolower(html_entity_decode((string)$n, ENT_QUOTES, 'UTF-8')) === my_strtolower($u['username']))
				{
					$names[$n] = $u['fancyname'];
				}
			}
		}
	}
	return preg_replace_callback($find, function ($x) use ($names)
	{
		return empty($names[$x[2]]) ? $x[0] : $x[1].$names[$x[2]].$x[3];
	}, $html);
}
function fancynames_links($html)
{
	global $db;
	static $known = array();
	$find = '~(<a\b[^>]*\bhref="[^"]*(?:member\.php\?action=profile&(?:amp;)?uid=|/user-|"user-)(\d+)(?:\.html)?"[^>]*)>(.*?)</a>~s';
	if (!preg_match_all($find, $html, $m))
	{
		return $html;
	}
	$need = array_diff(array_unique(array_map('intval', $m[2])), array_keys($known));
	if ($need)
	{
		foreach ($need as $uid)
		{
			$known[$uid] = null;
		}
		$q = $db->simple_select('users', 'uid, username, fancyname', "fancyname<>'' AND uid IN (".implode(',', $need).')');
		while ($u = $db->fetch_array($q))
		{
			$known[(int)$u['uid']] = $u;
		}
	}
	$new = preg_replace_callback($find, function ($x) use ($known)
	{
		$u = $known[(int)$x[2]];
		if (!$u)
		{
			return $x[0];
		}
		$real = htmlspecialchars_uni($u['username']);
		$in = preg_replace_callback('~(^|>)(\s*)'.preg_quote($real, '~').'(\s*)(?=<|$)~', function ($y) use ($u)
		{
			return $y[1].$y[2].$u['fancyname'].$y[3];
		}, $x[3], 1, $n);
		if (!$n)
		{
			return $x[0];
		}
		return $x[1].(fancynames_staff() && strpos($x[1], ' title=') === false ? ' title="Username: '.$real.'"' : '').'>'.$in.'</a>';
	}, $html);
	return $new === null ? $html : $new;
}
function fancynames_ready()
{
	global $mybb;
	return isset($mybb->user) && is_array($mybb->user) && (array_key_exists('fancyname', $mybb->user) || fancynames_is_installed());
}
function fancynames_page($contents)
{
	global $fancynames_swap;
	if (!fancynames_ready())
	{
		return $contents;
	}
	$contents = fancynames_quotes(fancynames_links($contents));
	return empty($fancynames_swap) ? $contents : strtr($contents, $fancynames_swap);
}
function fancynames_post(&$post)
{
	if (!empty($post['profilelink']) && fancynames_ready())
	{
		$post['profilelink'] = fancynames_links($post['profilelink']);
	}
	if (!empty($post['message']) && fancynames_ready())
	{
		$post['message'] = fancynames_quotes($post['message']);
	}
	return $post;
}
function fancynames_profile()
{
	global $mybb, $lang, $memprofile, $formattedname, $fancynames_swap;
	if (empty($memprofile['fancyname']))
	{
		return;
	}
	$real = $memprofile['username']; // the forum has already made this safe to show
	$formattedname = str_replace($real, $memprofile['fancyname'], $formattedname);
	if (!fancynames_staff())
	{
		// Everyone else: the display name in the page title and headings too ("Livewire's Forum Info" and so on)
		$fancynames_swap = array();
		foreach (array('profile', 'nav_profile', 'users_forum_info', 'users_contact_details', 'send_pm', 'away_note', 'users_additional_info', 'users_signature', 'send_user_email') as $k)
		{
			$t = isset($lang->$k) ? (string)$lang->$k : '';
			if ($t !== $real && strpos($t, $real) !== false)
			{
				$fancynames_swap[$t] = str_replace($real, $memprofile['fancyname'], $t);
			}
		}
		return;
	}
	$formattedname .= '</strong></span> <span class="smalltext">(username: '.$real.') '.(!empty($memprofile['gameid']) ? '[game name: remove it in the Mod MCP]' : '<a href="member.php?action=profile&amp;uid='.(int)$memprofile['uid'].'&amp;removefancy=1&amp;my_post_key='.$mybb->post_code.'" onclick="var u=this.href;MyBB.prompt(\'Remove this display name?\',{buttons:[{title:yes_confirm,value:true},{title:no_confirm,value:false}],submit:function(e,v){if(v){window.location=u;}}});return false;">[remove display name]</a>').'</span><span class="largetext"><strong>';
}
function fancynames_remove()
{
	global $mybb, $db;
	$uid = $mybb->get_input('uid', MyBB::INPUT_INT);
	if ($mybb->get_input('removefancy', MyBB::INPUT_INT) !== 1 || $uid < 1 || !fancynames_staff())
	{
		return;
	}
	verify_post_check($mybb->get_input('my_post_key'));
	$db->update_query('users', array('fancyname' => ''), "uid='".$uid."'");
	log_moderator_action(array('uid' => $uid), 'Removed a display name');
	redirect('member.php?action=profile&uid='.$uid, 'The display name was removed.');
}

// ---------- User CP > Edit Profile ----------
function fancynames_field()
{
	global $mybb, $customfields;
	if (!fancynames_ready())
	{
		return;
	}
	if (!empty($mybb->user['gameid']))
	{
		// One account with the game: the name is chosen there
		$customfields .= '<br /><fieldset class="trow2"><legend><strong>Display name</strong></legend><span class="smalltext">Your display name comes from the game. To change it, open the game and go to <strong>Options &gt; Display name</strong>.</span></fieldset>';
		return;
	}
	$now = isset($mybb->user['fancyname']) ? $mybb->user['fancyname'] : '';
	$customfields .= '<br /><fieldset class="trow2"><legend><strong>Display name</strong></legend>
<span class="smalltext">The name other members see. Type a name, or copy fancy text, symbols or emojis from any website and paste them here. '.FANCYNAMES_MIN.' to '.FANCYNAMES_MAX.' characters. Leave it empty to use your username. You still log in with <strong>'.htmlspecialchars_uni($mybb->user['username']).'</strong>.</span><br />
<input type="text" class="textbox" name="fancyname" id="fancyname" size="30" maxlength="200" autocomplete="off" value="'.$now.'" placeholder="'.htmlspecialchars_uni($mybb->user['username']).'" />
</fieldset>';
}
function fancynames_save()
{
	global $mybb, $db;
	if (!isset($mybb->input['fancyname']) || !empty($mybb->user['gameid']) || (int)$mybb->user['uid'] < 1 || !fancynames_ready())
	{
		return;
	}
	$name = fancynames_clean($mybb->get_input('fancyname'));
	$html = $name === '' || $name === $mybb->user['username'] ? '' : fancynames_html($name);
	if ($html === (isset($mybb->user['fancyname']) ? $mybb->user['fancyname'] : ''))
	{
		return;
	}
	if ($html !== '')
	{
		$bad = fancynames_problem($name, $mybb->user);
		if ($bad !== '')
		{
			error($bad.' Please go back and try another one.');
		}
	}
	$db->update_query('users', array('fancyname' => $db->escape_string($html)), "uid='".(int)$mybb->user['uid']."'");
	$mybb->user['fancyname'] = $html;
}
