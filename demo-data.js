/* ==========================================================================
   demo-data.js — Rich, deterministic demo dataset for all five leagues
   --------------------------------------------------------------------------
   • Team names & player names are English; UI copy lives in app.js.
   • Standings are produced by simulating the first half of a double
     round-robin (18 rounds for 20-team leagues, 17 for 18-team leagues),
     so P/W/D/L/GF/GA/PTS and last-5 form are always mathematically coherent.
   • No external assets are required: crests are drawn from team colours.
   ========================================================================== */
(function (global) {
  'use strict';

  const FT = global.FT = global.FT || {};
  const DAY = 86400000;

  /* --------------------------------------------------------------------------
     Team database: id, English name, short code, 3 official-inspired colours,
     crest style, five English player names (first four are attacking players).
     -------------------------------------------------------------------------- */
  function t(id, name, short, c1, c2, c3, style, players) {
    return { id, name, short, colors: [c1, c2, c3], style, players };
  }

  const TEAMS = {
    pl: [
      t('ars', 'Arsenal', 'ARS', '#EF0107', '#FFFFFF', '#063672', 'shield', ['Bukayo Saka', 'Martin Odegaard', 'Viktor Gyokeres', 'Declan Rice', 'Gabriel Martinelli']),
      t('avl', 'Aston Villa', 'AVL', '#670E36', '#95BFE5', '#FFD700', 'circle', ['Ollie Watkins', 'Morgan Rogers', 'Youri Tielemans', 'Leon Bailey', 'John McGinn']),
      t('bou', 'Bournemouth', 'BOU', '#DA291C', '#000000', '#FFFFFF', 'stripes', ['Antoine Semenyo', 'Evanilson', 'Justin Kluivert', 'Marcus Tavernier', 'Ryan Christie']),
      t('bre', 'Brentford', 'BRE', '#E30613', '#FFFFFF', '#140F0A', 'stripes', ['Igor Thiago', 'Kevin Schade', 'Mikkel Damsgaard', 'Yoane Wissa', 'Keane Lewis-Potter']),
      t('bha', 'Brighton', 'BHA', '#0057B8', '#FFFFFF', '#FFCD00', 'circle', ['Danny Welbeck', 'Joao Pedro', 'Kaoru Mitoma', 'Georginio Rutter', 'Yankuba Minteh']),
      t('bur', 'Burnley', 'BUR', '#6C1D45', '#99D6EA', '#FFFFFF', 'shield', ['Lyle Foster', 'Zian Flemming', 'Josh Brownhill', 'Jaidon Anthony', 'Jay Rodriguez']),
      t('che', 'Chelsea', 'CHE', '#034694', '#FFFFFF', '#DBA111', 'circle', ['Cole Palmer', 'Joao Pedro', 'Enzo Fernandez', 'Pedro Neto', 'Nicolas Jackson']),
      t('cry', 'Crystal Palace', 'CRY', '#1B458F', '#C4122E', '#FFFFFF', 'shield', ['Jean-Philippe Mateta', 'Eberechi Eze', 'Ismaila Sarr', 'Daichi Kamada', 'Daniel Munoz']),
      t('eve', 'Everton', 'EVE', '#003399', '#FFFFFF', '#FFD700', 'shield', ['Iliman Ndiaye', 'Beto', 'Jack Harrison', 'Dwight McNeil', 'James Garner']),
      t('ful', 'Fulham', 'FUL', '#FFFFFF', '#000000', '#CC0000', 'banner', ['Raul Jimenez', 'Rodrigo Muniz', 'Alex Iwobi', 'Andreas Pereira', 'Antonee Robinson']),
      t('lee', 'Leeds United', 'LEE', '#FFFFFF', '#FFCD00', '#1D428A', 'shield', ['Daniel James', 'Joel Piroe', 'Brenden Aaronson', 'Wilfried Gnonto', 'Lukas Nmecha']),
      t('liv', 'Liverpool', 'LIV', '#C8102E', '#00B2A9', '#F6EB61', 'shield', ['Mohamed Salah', 'Florian Wirtz', 'Hugo Ekitike', 'Cody Gakpo', 'Dominik Szoboszlai']),
      t('mci', 'Manchester City', 'MCI', '#6CABDD', '#1C2C5B', '#FFFFFF', 'circle', ['Erling Haaland', 'Phil Foden', 'Jeremy Doku', 'Omar Marmoush', 'Bernardo Silva']),
      t('mun', 'Manchester United', 'MUN', '#DA291C', '#FBE122', '#000000', 'shield', ['Bruno Fernandes', 'Bryan Mbeumo', 'Matheus Cunha', 'Benjamin Sesko', 'Amad Diallo']),
      t('new', 'Newcastle United', 'NEW', '#241F20', '#FFFFFF', '#41B6E6', 'stripes', ['Alexander Isak', 'Anthony Gordon', 'Bruno Guimaraes', 'Harvey Barnes', 'Nick Woltemade']),
      t('nfo', 'Nottingham Forest', 'NFO', '#DD0000', '#FFFFFF', '#1B3D2F', 'circle', ['Chris Wood', 'Morgan Gibbs-White', 'Callum Hudson-Odoi', 'Taiwo Awoniyi', 'Elliot Anderson']),
      t('sun', 'Sunderland', 'SUN', '#EB172B', '#FFFFFF', '#211E1F', 'stripes', ['Wilson Isidor', 'Enzo Le Fee', 'Chris Rigg', 'Eliezer Mayenda', 'Patrick Roberts']),
      t('tot', 'Tottenham Hotspur', 'TOT', '#132257', '#FFFFFF', '#C7A65B', 'shield', ['Dominic Solanke', 'Mohammed Kudus', 'Richarlison', 'Xavi Simons', 'Brennan Johnson']),
      t('whu', 'West Ham United', 'WHU', '#7A263A', '#1BB1E7', '#F3D459', 'shield', ['Jarrod Bowen', 'Niclas Fullkrug', 'Lucas Paqueta', 'Crysencio Summerville', 'Tomas Soucek']),
      t('wol', 'Wolverhampton', 'WOL', '#FDB913', '#231F20', '#FFFFFF', 'hex', ['Jorgen Strand Larsen', 'Hwang Hee-chan', 'Pablo Sarabia', 'Joao Gomes', 'Rodrigo Gomes'])
    ],
    laliga: [
      t('ala', 'Alaves', 'ALA', '#0761AF', '#FFFFFF', '#E4002B', 'shield', ['Lucas Boye', 'Toni Martinez', 'Carlos Vicente', 'Jon Guridi', 'Antonio Blanco']),
      t('ath', 'Athletic Club', 'ATH', '#EE2523', '#FFFFFF', '#000000', 'stripes', ['Nico Williams', 'Oihan Sancet', 'Gorka Guruzeta', 'Inaki Williams', 'Alex Berenguer']),
      t('atm', 'Atletico Madrid', 'ATM', '#CB3524', '#FFFFFF', '#272E61', 'stripes', ['Julian Alvarez', 'Antoine Griezmann', 'Alexander Sorloth', 'Giuliano Simeone', 'Nico Gonzalez']),
      t('bar', 'Barcelona', 'BAR', '#A50044', '#004D98', '#EDBB00', 'stripes', ['Robert Lewandowski', 'Lamine Yamal', 'Raphinha', 'Ferran Torres', 'Pedri']),
      t('cel', 'Celta Vigo', 'CEL', '#8AC3EE', '#FFFFFF', '#E4002B', 'shield', ['Iago Aspas', 'Borja Iglesias', 'Bryan Zaragoza', 'Williot Swedberg', 'Fran Beltran']),
      t('elc', 'Elche', 'ELC', '#00913A', '#FFFFFF', '#D4001A', 'hex', ['Rafa Mir', 'Andre Silva', 'German Valera', 'Alex Febas', 'Helibelton Palacios']),
      t('esp', 'Espanyol', 'ESP', '#007FC8', '#FFFFFF', '#E4002B', 'circle', ['Roberto Fernandez', 'Javi Puado', 'Pere Milla', 'Ivan Cardona', 'Edu Exposito']),
      t('get', 'Getafe', 'GET', '#005999', '#FFFFFF', '#E4002B', 'shield', ['Mauro Arambarri', 'Borja Mayoral', 'Christantus Uche', 'Adrian Liso', 'Luis Milla']),
      t('gir', 'Girona', 'GIR', '#CD2534', '#FFFFFF', '#FFD200', 'stripes', ['Cristhian Stuani', 'Vladyslav Vanat', 'Bryan Gil', 'Ivan Martin', 'Portu']),
      t('lev', 'Levante', 'LEV', '#B4053F', '#005CA9', '#FFFFFF', 'banner', ['Ivan Romero', 'Etta Eyong', 'Carlos Alvarez', 'Jose Luis Morales', 'Jeremiah Bokusu']),
      t('mll', 'Mallorca', 'MLL', '#E20613', '#000000', '#FFFFFF', 'shield', ['Vedat Muriqi', 'Cyle Larin', 'Sergi Darder', 'Antonio Sanchez', 'Dani Rodriguez']),
      t('osa', 'Osasuna', 'OSA', '#D91A21', '#0A346F', '#FFFFFF', 'shield', ['Ante Budimir', 'Raul Garcia', 'Aimar Oroz', 'Moi Gomez', 'Ruben Garcia']),
      t('ray', 'Rayo Vallecano', 'RAY', '#FFFFFF', '#E53027', '#000000', 'banner', ['Alvaro Garcia', 'Isi Palazon', 'Randy Nteka', 'Jorge de Frutos', 'Oscar Valentin']),
      t('bet', 'Real Betis', 'BET', '#0BB363', '#FFFFFF', '#005CA9', 'circle', ['Antony', 'Cucho Hernandez', 'Isco', 'Giovani Lo Celso', 'Pablo Fornals']),
      t('rma', 'Real Madrid', 'RMA', '#FFFFFF', '#FEBE10', '#00529F', 'circle', ['Kylian Mbappe', 'Vinicius Junior', 'Jude Bellingham', 'Rodrygo', 'Arda Guler']),
      t('ovi', 'Real Oviedo', 'OVI', '#0050A0', '#FFFFFF', '#FFD100', 'shield', ['Salomon Rondon', 'Federico Vinas', 'Ilyas Chaira', 'Santi Cazorla', 'Alberto Reina']),
      t('rso', 'Real Sociedad', 'RSO', '#0067B1', '#FFFFFF', '#E4002B', 'stripes', ['Mikel Oyarzabal', 'Takefusa Kubo', 'Orri Oskarsson', 'Ander Barrenetxea', 'Brais Mendez']),
      t('sev', 'Sevilla', 'SEV', '#FFFFFF', '#D4001A', '#000000', 'shield', ['Isaac Romero', 'Dodi Lukebakio', 'Ruben Vargas', 'Peque', 'Lucien Agoume']),
      t('val', 'Valencia', 'VAL', '#FFFFFF', '#000000', '#EE3524', 'banner', ['Hugo Duro', 'Diego Lopez', 'Luis Rioja', 'Andre Almeida', 'Pepelu']),
      t('vil', 'Villarreal', 'VIL', '#FFE667', '#005187', '#FFFFFF', 'circle', ['Ayoze Perez', 'Nicolas Pepe', 'Gerard Moreno', 'Tajon Buchanan', 'Alberto Moleiro'])
    ],
    seriea: [
      t('ata', 'Atalanta', 'ATA', '#1E71B8', '#000000', '#FFFFFF', 'stripes', ['Ademola Lookman', 'Gianluca Scamacca', 'Charles De Ketelaere', 'Lazar Samardzic', 'Mario Pasalic']),
      t('bol', 'Bologna', 'BOL', '#1A2F48', '#A21C25', '#FFFFFF', 'shield', ['Riccardo Orsolini', 'Santiago Castro', 'Jonathan Rowe', 'Jens Odgaard', 'Lewis Ferguson']),
      t('cag', 'Cagliari', 'CAG', '#A31621', '#002350', '#FFFFFF', 'shield', ['Roberto Piccoli', 'Sebastiano Esposito', 'Zito Luvumbo', 'Mattia Felici', 'Nadir Zortea']),
      t('com', 'Como', 'COM', '#003DA5', '#FFFFFF', '#D4AF37', 'circle', ['Nico Paz', 'Assane Diao', 'Patrick Cutrone', 'Alvaro Morata', 'Lucas Da Cunha']),
      t('cre', 'Cremonese', 'CRE', '#C8102E', '#7A7D81', '#FFFFFF', 'stripes', ['Jamie Vardy', 'Federico Bonazzoli', 'Franco Vazquez', 'Dennis Johnsen', 'Michele Castagnetti']),
      t('fio', 'Fiorentina', 'FIO', '#482E92', '#FFFFFF', '#E4002B', 'shield', ['Moise Kean', 'Edin Dzeko', 'Albert Gudmundsson', 'Riccardo Sottil', 'Cher Ndour']),
      t('gen', 'Genoa', 'GEN', '#A21C25', '#002350', '#FFD200', 'circle', ['Andrea Pinamonti', 'Lorenzo Colombo', 'Vitinha', 'Junior Messias', 'Morten Frendrup']),
      t('ver', 'Hellas Verona', 'VER', '#FFD200', '#002F6C', '#FFFFFF', 'hex', ['Gift Orban', 'Giovanni Simeone', 'Amin Sarr', 'Tomas Suslov', 'Darko Lazovic']),
      t('int', 'Inter', 'INT', '#0068A8', '#000000', '#FFFFFF', 'circle', ['Lautaro Martinez', 'Marcus Thuram', 'Hakan Calhanoglu', 'Federico Dimarco', 'Denzel Dumfries']),
      t('juv', 'Juventus', 'JUV', '#000000', '#FFFFFF', '#D4AF37', 'stripes', ['Dusan Vlahovic', 'Kenan Yildiz', 'Jonathan David', 'Francisco Conceicao', 'Manuel Locatelli']),
      t('laz', 'Lazio', 'LAZ', '#87D8F7', '#FFFFFF', '#002B5C', 'shield', ['Valentin Castellanos', 'Boulaye Dia', 'Mattia Zaccagni', 'Gustav Isaksen', 'Mattia Guendouzi']),
      t('lec', 'Lecce', 'LEC', '#FFD200', '#E4002B', '#002F6C', 'stripes', ['Nikola Krstovic', 'Santiago Pierotti', 'Tete Morente', 'Medon Berisha', 'Antonino Gallo']),
      t('mil', 'AC Milan', 'MIL', '#FB090B', '#000000', '#FFFFFF', 'stripes', ['Rafael Leao', 'Christian Pulisic', 'Santiago Gimenez', 'Luka Modric', 'Adrien Rabiot']),
      t('nap', 'Napoli', 'NAP', '#12A0D7', '#FFFFFF', '#003C82', 'circle', ['Romelu Lukaku', 'Kevin De Bruyne', 'Scott McTominay', 'David Neres', 'Matteo Politano']),
      t('par', 'Parma', 'PAR', '#FFD200', '#003DA5', '#000000', 'shield', ['Mateo Pellegrino', 'Adrian Benedyczak', 'Dennis Man', 'Pontus Almqvist', 'Nahuel Estevez']),
      t('pis', 'Pisa', 'PIS', '#002F6C', '#000000', '#FFFFFF', 'hex', ['Stefano Moreo', 'Mbala Nzola', 'Marius Marin', 'Matteo Tramoni', 'Giuseppe Aprea']),
      t('rom', 'Roma', 'ROM', '#8E1F2F', '#F0BC42', '#FFFFFF', 'shield', ['Paulo Dybala', 'Artem Dovbyk', 'Matias Soule', 'Evan Ferguson', 'Lorenzo Pellegrini']),
      t('sas', 'Sassuolo', 'SAS', '#00A752', '#000000', '#FFFFFF', 'stripes', ['Domenico Berardi', 'Armand Lauriente', 'Cristian Volpato', 'Edoardo Pieragnolo', 'Kristian Thorstvedt']),
      t('tor', 'Torino', 'TOR', '#8B1A1A', '#FFFFFF', '#D4AF37', 'shield', ['Duvan Zapata', 'Che Adams', 'Nikola Vlasic', 'Antonio Sanabria', 'Ivan Ilic']),
      t('udi', 'Udinese', 'UDI', '#000000', '#FFFFFF', '#D4AF37', 'stripes', ['Keinan Davis', 'Adam Buksa', 'Florian Thauvin', 'Jurgen Ekkelenkamp', 'Sandi Lovric'])
    ],
    bundesliga: [
      t('aug', 'Augsburg', 'AUG', '#BA3733', '#46714D', '#FFFFFF', 'shield', ['Phillip Tietz', 'Samuel Essende', 'Mergim Berisha', 'Alexis Claude-Maurice', 'Elvis Rexhbecaj']),
      t('fcu', 'Union Berlin', 'FCU', '#EB1923', '#FFFFFF', '#FFD700', 'circle', ['Andrej Ilic', 'Benedict Hollerbach', 'Woo-yeong Jeong', 'Ivan Prtajin', 'Christopher Trimmel']),
      t('wer', 'Werder Bremen', 'WER', '#1D9053', '#FFFFFF', '#000000', 'diamond', ['Marvin Ducksch', 'Jens Stage', 'Romano Schmid', 'Justin Njinmah', 'Leonardo Bittencourt']),
      t('bvb', 'Borussia Dortmund', 'BVB', '#FDE100', '#000000', '#FFFFFF', 'circle', ['Serhou Guirassy', 'Karim Adeyemi', 'Julian Brandt', 'Maximilian Beier', 'Felix Nmecha']),
      t('sge', 'Eintracht Frankfurt', 'SGE', '#E1000F', '#000000', '#FFFFFF', 'shield', ['Jonathan Burkardt', 'Ansgar Knauff', 'Mario Gotze', 'Ritsu Doan', 'Hugo Larsson']),
      t('scf', 'Freiburg', 'SCF', '#E2001A', '#000000', '#FFFFFF', 'shield', ['Vincenzo Grifo', 'Michael Gregoritsch', 'Lucas Holer', 'Junior Adamu', 'Maximilian Eggestein']),
      t('hsv', 'Hamburger SV', 'HSV', '#0066B3', '#000000', '#FFFFFF', 'diamond', ['Robert Glatzel', 'Ransford Konigsdorffer', 'Jean-Luc Dompe', 'Bakery Jatta', 'Nicolai Remberg']),
      t('fch', 'Heidenheim', 'FCH', '#E30613', '#003B79', '#FFFFFF', 'shield', ['Budu Zivzivadze', 'Marvin Pieringer', 'Mathias Honsak', 'Paul Wanner', 'Jan Schoppner']),
      t('tsg', 'Hoffenheim', 'TSG', '#1C63B7', '#FFFFFF', '#E4002B', 'stripes', ['Andrej Kramaric', 'Fisnik Asllani', 'Bazoumana Toure', 'Tim Lemperle', 'Dennis Geiger']),
      t('koe', 'FC Cologne', 'KOE', '#ED1C24', '#FFFFFF', '#000000', 'shield', ['Said El Mala', 'Jakub Kaminski', 'Ragnar Ache', 'Luca Waldschmidt', 'Denis Huseinbasic']),
      t('rbl', 'RB Leipzig', 'RBL', '#DD0741', '#FFFFFF', '#001F47', 'shield', ['Yussuf Poulsen', 'Antonio Nusa', 'Christoph Baumgartner', 'Ridle Baku', 'David Raum']),
      t('b04', 'Bayer Leverkusen', 'B04', '#E32221', '#000000', '#FFFFFF', 'circle', ['Patrik Schick', 'Alejandro Grimaldo', 'Malik Tillman', 'Ernest Poku', 'Exequiel Palacios']),
      t('m05', 'Mainz 05', 'M05', '#C3141E', '#FFFFFF', '#003D7C', 'shield', ['Nadiem Amiri', 'Paul Nebel', 'Armindo Sieb', 'Dominik Kohr', 'Silvan Widmer']),
      t('bmg', 'Borussia Monchengladbach', 'BMG', '#000000', '#FFFFFF', '#00A650', 'diamond', ['Tim Kleindienst', 'Kevin Stoger', 'Franck Honorat', 'Rocco Reitz', 'Joe Scally']),
      t('fcb', 'Bayern Munich', 'FCB', '#DC052D', '#0066B2', '#FFFFFF', 'circle', ['Harry Kane', 'Jamal Musiala', 'Michael Olise', 'Luis Diaz', 'Serge Gnabry']),
      t('fcp', 'St. Pauli', 'FCP', '#624A2E', '#FFFFFF', '#E30613', 'shield', ['Elias Saad', 'Morgan Guilavogui', 'Jackson Irvine', 'Danel Sinani', 'Carlo Boukhalfa']),
      t('vfb', 'VfB Stuttgart', 'VFB', '#E32219', '#FFFFFF', '#FFD700', 'shield', ['Ermedin Demirovic', 'Deniz Undav', 'Chris Fuhrich', 'Jamie Leweling', 'Angelo Stiller']),
      t('wob', 'Wolfsburg', 'WOB', '#65B32E', '#FFFFFF', '#000000', 'circle', ['Jonas Wind', 'Mohamed Amoura', 'Christian Eriksen', 'Patrick Wimmer', 'Maximilian Arnold'])
    ],
    ligue1: [
      t('ang', 'Angers', 'ANG', '#000000', '#FFFFFF', '#E4002B', 'shield', ['Sidiki Cherif', 'Himad Abdelli', 'Adrien Hunou', 'Haris Belkebla', 'Yassin Belkhdim']),
      t('aux', 'Auxerre', 'AUX', '#0055A4', '#FFFFFF', '#EF4135', 'shield', ['Lassine Sinayoko', 'Gaetan Perrin', 'Rayan Raveloson', 'Elisha Owusu', 'Theo Bair']),
      t('bre', 'Brest', 'BRE', '#E30613', '#FFFFFF', '#000000', 'shield', ['Ludovic Ajorque', 'Romain Del Castillo', 'Kamory Doumbia', 'Mahdi Camara', 'Mama Balde']),
      t('hav', 'Le Havre', 'HAC', '#0055A4', '#8AC3EE', '#FFFFFF', 'diamond', ['Yassine Kechta', 'Issa Soumare', 'Josue Casimir', 'Rassoul Ndiaye', 'Gautier Lloris']),
      t('len', 'Lens', 'RCL', '#FFD100', '#E4002B', '#000000', 'stripes', ['Florian Sotoca', 'Wesley Said', 'Odsonne Edouard', 'Adrien Thomasson', 'Neil El Aynaoui']),
      t('lil', 'Lille', 'LIL', '#E01E2D', '#FFFFFF', '#003D7C', 'shield', ['Olivier Giroud', 'Matias Fernandez-Pardo', 'Hakon Haraldsson', 'Osame Sahraoui', 'Benjamin Andre']),
      t('lor', 'Lorient', 'FCL', '#FF6A13', '#000000', '#FFFFFF', 'shield', ['Bamba Dieng', 'Aiyegun Tosin', 'Laurent Abergel', 'Theo Le Bris', 'Panos Katseris']),
      t('lyo', 'Lyon', 'OL', '#FFFFFF', '#E4002B', '#003DA5', 'shield', ['Malick Fofana', 'Ernest Nuamah', 'Corentin Tolisso', 'Georges Mikautadze', 'Pavel Sulc']),
      t('mar', 'Marseille', 'OM', '#2FAEE0', '#FFFFFF', '#E4002B', 'circle', ['Mason Greenwood', 'Amine Gouiri', 'Luis Henrique', 'Bilal Nadir', 'Pierre-Emile Hojbjerg']),
      t('met', 'Metz', 'FCM', '#8B1E3F', '#FFFFFF', '#000000', 'shield', ['Habib Diallo', 'Cheikh Sabaly', 'Gael Kakuta', 'Arthur Atta', 'Koffi Kouao']),
      t('mon', 'Monaco', 'ASM', '#E51B22', '#FFFFFF', '#000000', 'shield', ['Folarin Balogun', 'Aleksandr Golovin', 'Takumi Minamino', 'Mika Biereth', 'Maghnes Akliouche']),
      t('nan', 'Nantes', 'FCN', '#FFD100', '#00A650', '#FFFFFF', 'banner', ['Matthis Abline', 'Mostafa Mohamed', 'Louis Leroux', 'Johann Lepenant', 'Nicolas Cozza']),
      t('nic', 'Nice', 'NIC', '#E4022D', '#000000', '#FFFFFF', 'shield', ['Terem Moffi', 'Sofiane Diop', 'Jeremie Boga', 'Morgan Sanson', 'Jonathan Clauss']),
      t('pfc', 'Paris FC', 'PFC', '#003D7C', '#FFFFFF', '#E4002B', 'shield', ['Ilan Kebbal', 'Jean-Philippe Krasso', 'Moses Simon', 'Maxime Lopez', 'Adama Camara']),
      t('psg', 'Paris Saint-Germain', 'PSG', '#004170', '#DA291C', '#FFFFFF', 'circle', ['Ousmane Dembele', 'Bradley Barcola', 'Goncalo Ramos', 'Desire Doue', 'Vitinha']),
      t('ren', 'Rennes', 'SRFC', '#E13327', '#000000', '#FFFFFF', 'shield', ['Esteban Lepaul', 'Ludovic Blas', 'Arnaud Kalimuendo', 'Dango Ouattara', 'Azor Matusiwa']),
      t('str', 'Strasbourg', 'RCS', '#009FE3', '#FFFFFF', '#E4002B', 'shield', ['Emanuel Emegha', 'Diego Moreira', 'Sebastian Nanasi', 'Valentino Barco', 'Habib Diarra']),
      t('tfc', 'Toulouse', 'TFC', '#6E317A', '#FFFFFF', '#000000', 'diamond', ['Frank Magri', 'Emersonn', 'Shavy Babicka', 'Cristian Casseres', 'Charlie Cresswell'])
    ]
  };

  /* Map team ids per league and add convenience fields */
  const TEAM_MAP = {};
  Object.keys(TEAMS).forEach(function (leagueId) {
    TEAM_MAP[leagueId] = {};
    TEAMS[leagueId].forEach(function (team, index) {
      team.leagueId = leagueId;
      team.strength = index; // 0 = strongest (used by the demo simulation)
      TEAM_MAP[leagueId][team.id] = team;
    });
  });

  /* --------------------------------------------------------------------------
     Deterministic random helpers
     -------------------------------------------------------------------------- */
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function randRange(rng, min, max) { return min + rng() * (max - min); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }
  function faDigits(value) { return String(value).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }

  function poisson(lambda, rng) {
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= rng(); } while (p > L && k < 12);
    return k - 1;
  }

  const SCORER_WEIGHTS = [0.31, 0.26, 0.21, 0.14, 0.08];
  function pickScorer(team, rng) {
    let roll = rng(), acc = 0;
    for (let i = 0; i < SCORER_WEIGHTS.length; i++) {
      acc += SCORER_WEIGHTS[i];
      if (roll <= acc) return team.players[Math.min(i, team.players.length - 1)];
    }
    return team.players[0];
  }

  function pickAssist(team, scorer, rng) {
    const others = team.players.filter(function (p) { return p !== scorer; });
    return pick(others, rng);
  }

  function localDateKey(date) {
    const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  /* --------------------------------------------------------------------------
     Standings simulation (deterministic, mathematically consistent)
     -------------------------------------------------------------------------- */
  const standingsCache = {};

  function circleRounds(n) {
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(i);
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i], b = arr[n - 1 - i];
        if ((r + i) % 2 === 0) pairs.push([a, b]); else pairs.push([b, a]);
      }
      rounds.push(pairs);
      arr.splice(1, 0, arr.pop());
    }
    return rounds;
  }

  function genGoalList(team, count, rng) {
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push({ player: pickScorer(team, rng), minute: randInt(rng, 3, 92) });
    }
    return list.sort(function (a, b) { return a.minute - b.minute; });
  }

  function genCardList(team, rng) {
    const list = [];
    const yellows = randInt(rng, 0, 2);
    for (let i = 0; i < yellows; i++) {
      list.push({ player: pick(team.players, rng), minute: randInt(rng, 12, 88), type: 'yellow' });
    }
    if (rng() < 0.055) {
      list.push({ player: pick(team.players, rng), minute: randInt(rng, 35, 88), type: 'red' });
    }
    return list.sort(function (a, b) { return a.minute - b.minute; });
  }

  function getStandings(leagueId, now) {
    now = now || new Date();
    const cacheKey = localDateKey(now);
    if (standingsCache[leagueId] && standingsCache[leagueId].key === cacheKey) {
      return standingsCache[leagueId].rows;
    }

    const teams = TEAMS[leagueId];
    const n = teams.length;
    const roundsCount = n === 20 ? 18 : 17;
    const rng = mulberry32(hashStr(leagueId + '|table-v3|' + cacheKey));
    const rounds = circleRounds(n);
    const table = {};

    teams.forEach(function (team) {
      table[team.id] = { team, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, form: [] };
    });

    for (let r = 0; r < roundsCount; r++) {
      const matchDate = new Date(now.getTime() - (roundsCount - 1 - r) * 7 * DAY - 2 * DAY);
      matchDate.setHours(20, 0, 0, 0);

      rounds[r].forEach(function (pair) {
        const home = teams[pair[0]], away = teams[pair[1]];
        const sh = 1 - home.strength / (n - 1);
        const sa = 1 - away.strength / (n - 1);
        const lambdaH = clamp((1.34 + 1.2 * (sh - sa) + 0.3) * (0.82 + rng() * 0.36), 0.25, 3.6);
        const lambdaA = clamp((1.08 + 1.15 * (sa - sh)) * (0.82 + rng() * 0.36), 0.2, 3.3);
        const hg = poisson(lambdaH, rng), ag = poisson(lambdaA, rng);

        const scorersH = genGoalList(home, hg, rng), scorersA = genGoalList(away, ag, rng);
        const cardsH = genCardList(home, rng), cardsA = genCardList(away, rng);
        const hRow = table[home.id], aRow = table[away.id];

        hRow.played++; aRow.played++;
        hRow.gf += hg; hRow.ga += ag; aRow.gf += ag; aRow.ga += hg;

        let hRes, aRes;
        if (hg > ag) { hRes = 'W'; aRes = 'L'; hRow.won++; aRow.lost++; hRow.points += 3; }
        else if (hg < ag) { hRes = 'L'; aRes = 'W'; hRow.lost++; aRow.won++; aRow.points += 3; }
        else { hRes = 'D'; aRes = 'D'; hRow.drawn++; aRow.drawn++; hRow.points++; aRow.points++; }

        function summary(team, opp, gf, ga, isHome, res) {
          const venueFa = isHome ? 'در خانه' : 'در زمین حریف';
          if (res === 'W') return team.name + ' ' + venueFa + ' با نتیجه ' + faDigits(gf) + ' بر ' + faDigits(ga) + ' مقابل ' + opp.name + ' به برتری رسید.';
          if (res === 'D') return team.name + ' ' + venueFa + ' به تساوی ' + faDigits(gf) + ' بر ' + faDigits(ga) + ' مقابل ' + opp.name + ' رضایت داد.';
          return team.name + ' ' + venueFa + ' با نتیجه ' + faDigits(gf) + ' بر ' + faDigits(ga) + ' مغلوب ' + opp.name + ' شد.';
        }

        function formEntry(team, opp, res, gf, ga, isHome, scorersFor, scorersAgainst, cardsFor, cardsAgainst) {
          return {
            result: res,
            opponent: { id: opp.id, name: opp.name, short: opp.short, colors: opp.colors, style: opp.style, leagueId: leagueId },
            scoreFor: gf, scoreAgainst: ga, isHome: isHome,
            date: matchDate.toISOString(),
            scorersFor: scorersFor, scorersAgainst: scorersAgainst,
            cardsFor: cardsFor, cardsAgainst: cardsAgainst,
            summaryFa: summary(team, opp, gf, ga, isHome, res)
          };
        }

        hRow.form.push(formEntry(home, away, hRes, hg, ag, true, scorersH, scorersA, cardsH, cardsA));
        aRow.form.push(formEntry(away, home, aRes, ag, hg, false, scorersA, scorersH, cardsA, cardsH));
      });
    }

    const rows = Object.keys(table).map(function (id) {
      const row = table[id];
      const gd = row.gf - row.ga;
      return {
        rank: 0, team: row.team, teamId: row.team.id, leagueId: leagueId,
        played: row.played, won: row.won, drawn: row.drawn, lost: row.lost,
        gf: row.gf, ga: row.ga, gd: gd, points: row.points,
        form: row.form.slice(-(FT.CONFIG.FORM_LENGTH || 5))
      };
    });

    rows.sort(function (a, b) {
      return b.points - a.points || b.gd - a.gd || b.gf - a.gf || b.won - a.won || a.team.name.localeCompare(b.team.name);
    });
    rows.forEach(function (row, index) { row.rank = index + 1; });

    standingsCache[leagueId] = { key: cacheKey, rows: rows };
    return rows;
  }

  /* --------------------------------------------------------------------------
     Today's & yesterday's demo fixtures
     -------------------------------------------------------------------------- */
  const LEAGUE_MAP = {};
  FT.CONFIG.LEAGUES.forEach(function (league) { LEAGUE_MAP[league.id] = league; });

  const TODAY_FIXTURES = [
    /* ----- LIVE (shown first) ----- */
    { league: 'pl', home: 'ars', away: 'liv', status: 'live', phase: '2H', elapsed: 64, score: [2, 1], venue: 'Emirates Stadium', round: 'هفته ۱۸' },
    { league: 'pl', home: 'mci', away: 'che', status: 'live', phase: '1H', elapsed: 39, score: [1, 1], venue: 'Etihad Stadium', round: 'هفته ۱۸' },
    { league: 'laliga', home: 'bar', away: 'atm', status: 'live', phase: '2H', elapsed: 58, score: [1, 1], venue: 'Estadi Olimpic', round: 'هفته ۱۸' },
    { league: 'seriea', home: 'int', away: 'juv', status: 'live', phase: '2H', elapsed: 74, score: [2, 0], venue: 'San Siro', round: 'هفته ۱۷' },
    { league: 'bundesliga', home: 'fcb', away: 'bvb', status: 'live', phase: '2H', elapsed: 81, score: [3, 2], venue: 'Allianz Arena', round: 'هفته ۱۵' },
    { league: 'ligue1', home: 'psg', away: 'mar', status: 'live', phase: '2H', elapsed: 52, score: [1, 0], venue: 'Parc des Princes', round: 'هفته ۱۷' },
    /* ----- UPCOMING ----- */
    { league: 'pl', home: 'mun', away: 'tot', status: 'upcoming', phase: 'NS', inMinutes: 110, venue: 'Old Trafford', round: 'هفته ۱۸' },
    { league: 'laliga', home: 'rma', away: 'sev', status: 'upcoming', phase: 'NS', inMinutes: 175, venue: 'Santiago Bernabeu', round: 'هفته ۱۸' },
    { league: 'seriea', home: 'mil', away: 'nap', status: 'upcoming', phase: 'NS', inMinutes: 240, venue: 'San Siro', round: 'هفته ۱۷' },
    { league: 'bundesliga', home: 'b04', away: 'rbl', status: 'upcoming', phase: 'NS', inMinutes: 310, venue: 'BayArena', round: 'هفته ۱۵' },
    { league: 'ligue1', home: 'lyo', away: 'mon', status: 'upcoming', phase: 'NS', inMinutes: 145, venue: 'Groupama Stadium', round: 'هفته ۱۷' },
    /* ----- FINISHED ----- */
    { league: 'pl', home: 'new', away: 'avl', status: 'finished', phase: 'FT', elapsed: 90, score: [3, 1], agoMinutes: 215, venue: "St James' Park", round: 'هفته ۱۸' },
    { league: 'laliga', home: 'rso', away: 'vil', status: 'finished', phase: 'FT', elapsed: 90, score: [0, 2], agoMinutes: 260, venue: 'Reale Arena', round: 'هفته ۱۸' },
    { league: 'seriea', home: 'rom', away: 'laz', status: 'finished', phase: 'FT', elapsed: 90, score: [2, 1], agoMinutes: 310, venue: 'Stadio Olimpico', round: 'هفته ۱۷' },
    { league: 'bundesliga', home: 'sge', away: 'vfb', status: 'finished', phase: 'FT', elapsed: 90, score: [2, 2], agoMinutes: 180, venue: 'Deutsche Bank Park', round: 'هفته ۱۵' },
    { league: 'ligue1', home: 'lil', away: 'nic', status: 'finished', phase: 'FT', elapsed: 90, score: [1, 0], agoMinutes: 350, venue: 'Stade Pierre-Mauroy', round: 'هفته ۱۷' }
  ];

  const YESTERDAY_FIXTURES = [
    { league: 'pl', home: 'liv', away: 'mci', score: [2, 2], hour: 18, minute: 30, venue: 'Anfield', round: 'هفته ۱۷' },
    { league: 'pl', home: 'che', away: 'new', score: [1, 0], hour: 21, minute: 0, venue: 'Stamford Bridge', round: 'هفته ۱۷' },
    { league: 'laliga', home: 'rma', away: 'bar', score: [2, 1], hour: 21, minute: 0, venue: 'Santiago Bernabeu', round: 'هفته ۱۷' },
    { league: 'laliga', home: 'atm', away: 'val', score: [1, 0], hour: 18, minute: 30, venue: 'Metropolitano', round: 'هفته ۱۷' },
    { league: 'seriea', home: 'juv', away: 'rom', score: [1, 1], hour: 20, minute: 45, venue: 'Allianz Stadium', round: 'هفته ۱۶' },
    { league: 'seriea', home: 'nap', away: 'fio', score: [2, 0], hour: 18, minute: 0, venue: 'Stadio Diego Armando Maradona', round: 'هفته ۱۶' },
    { league: 'bundesliga', home: 'bvb', away: 'b04', score: [2, 2], hour: 19, minute: 30, venue: 'Signal Iduna Park', round: 'هفته ۱۴' },
    { league: 'bundesliga', home: 'fcb', away: 'rbl', score: [3, 1], hour: 21, minute: 30, venue: 'Allianz Arena', round: 'هفته ۱۴' },
    { league: 'ligue1', home: 'mar', away: 'lil', score: [2, 1], hour: 21, minute: 0, venue: 'Orange Velodrome', round: 'هفته ۱۶' },
    { league: 'ligue1', home: 'mon', away: 'psg', score: [1, 1], hour: 20, minute: 45, venue: 'Stade Louis II', round: 'هفته ۱۶' }
  ];

  function fixtureToMatch(fixture, index, kickoff, day, dayKey, status) {
    const home = TEAM_MAP[fixture.league][fixture.home];
    const away = TEAM_MAP[fixture.league][fixture.away];
    const st = status || fixture.status;
    const isFinished = st === 'finished';
    const isLive = st === 'live';
    return {
      id: 'demo-' + day + '-' + dayKey + '-' + fixture.league + '-' + fixture.home + '-' + fixture.away,
      leagueId: fixture.league,
      home: home,
      away: away,
      kickoff: kickoff.toISOString(),
      status: st,
      phase: isFinished ? 'FT' : (fixture.phase || (isLive ? '2H' : 'NS')),
      elapsed: isFinished ? 90 : (isLive ? fixture.elapsed : 0),
      score: fixture.score ? { home: fixture.score[0], away: fixture.score[1] } : null,
      venue: fixture.venue,
      round: fixture.round,
      day: day,
      isDemo: true,
      source: 'demo',
      index: index
    };
  }

  function buildMatches(now) {
    const dayKey = localDateKey(now);
    const today = TODAY_FIXTURES.map(function (fixture, index) {
      let kickoff;
      if (fixture.status === 'live') kickoff = new Date(now.getTime() - (fixture.elapsed + 15) * 60000);
      else if (fixture.status === 'upcoming') kickoff = new Date(now.getTime() + fixture.inMinutes * 60000);
      else kickoff = new Date(now.getTime() - fixture.agoMinutes * 60000);
      return fixtureToMatch(fixture, index, kickoff, 'today', dayKey, fixture.status);
    });

    const yesterday = YESTERDAY_FIXTURES.map(function (fixture, index) {
      const kickoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, fixture.hour, fixture.minute, 0, 0);
      return fixtureToMatch(fixture, index, kickoff, 'yesterday', dayKey, 'finished');
    });

    return { today, yesterday };
  }

  /* --------------------------------------------------------------------------
     On-demand match details (events, stats, shots with coords, corners)
     -------------------------------------------------------------------------- */
  const detailCache = {};

  function getMatchDetails(match) {
    if (!match || !match.home || !match.away) return null;
    if (detailCache[match.id]) return detailCache[match.id];

    if (match.status === 'upcoming') {
      const preview = { source: 'demo', approxCoordinates: true, events: [], stats: null, shots: [], corners: [] };
      detailCache[match.id] = preview;
      return preview;
    }

    const rng = mulberry32(hashStr(match.id + '|details-v3'));
    const finished = match.status === 'finished';
    const elapsed = clamp(Math.round(finished ? 90 : (match.elapsed || (match.phase === 'HT' ? 45 : 1))), 1, 90);
    const maxMinute = Math.max(2, elapsed - 1);
    const progress = elapsed / 90;
    const home = match.home, away = match.away;
    const homeGoals = match.score ? match.score.home : 0;
    const awayGoals = match.score ? match.score.away : 0;

    /* ---- Aggregate stats ---- */
    function sideStats(goals) {
      const shots = Math.max(goals, Math.round(3.5 + progress * 8.5 + rng() * 4.4 + goals * 0.7));
      const onTarget = clamp(Math.round(shots * (0.3 + rng() * 0.14)), goals, shots);
      const corners = Math.max(0, Math.round(progress * (3 + rng() * 4.6)));
      const fouls = Math.round(progress * (8 + rng() * 7)) + 1;
      const yellow = Math.min(fouls, randInt(rng, 0, Math.max(1, Math.round(1 + progress * 2))));
      const red = elapsed > 35 && rng() < 0.07 ? 1 : 0;
      return { shots, onTarget, corners, fouls, yellow, red };
    }
    const hs = sideStats(homeGoals), as = sideStats(awayGoals);
    const possessionHome = clamp(Math.round(50 + (rng() - 0.5) * 18 + (homeGoals - awayGoals) * 2), 34, 66);

    const stats = {
      possession: { home: possessionHome, away: 100 - possessionHome },
      shots: { home: hs.shots, away: as.shots },
      shotsOnTarget: { home: hs.onTarget, away: as.onTarget },
      corners: { home: hs.corners, away: as.corners },
      fouls: { home: hs.fouls, away: as.fouls },
      yellowCards: { home: hs.yellow, away: as.yellow },
      redCards: { home: hs.red, away: as.red },
      saves: { home: as.onTarget - awayGoals, away: hs.onTarget - homeGoals }
    };

    /* ---- Goals ---- */
    const goalEvents = [];
    function addGoals(side, team, count) {
      for (let i = 0; i < count; i++) {
        const player = pickScorer(team, rng);
        const penalty = rng() < 0.09;
        goalEvents.push({
          type: 'goal', side: side, teamId: team.id, player: player,
          assist: !penalty && rng() < 0.68 ? pickAssist(team, player, rng) : null,
          minute: randInt(rng, 1, maxMinute),
          detail: penalty ? 'penalty' : 'goal'
        });
      }
    }
    addGoals('home', home, homeGoals);
    addGoals('away', away, awayGoals);
    goalEvents.sort(function (a, b) { return a.minute - b.minute; });

    let runningH = 0, runningA = 0;
    goalEvents.forEach(function (g) {
      if (g.side === 'home') runningH++; else runningA++;
      g.scoreAfter = [runningH, runningA];
      g.id = 'goal-' + g.side + '-' + g.minute + '-' + (g.player || '').replace(/\s+/g, '-');
    });

    /* ---- Cards & substitutions ---- */
    const events = goalEvents.slice();
    const cards = { home: { yellow: [], red: [] }, away: { yellow: [], red: [] } };

    function addCards(side, team, yellow, red) {
      for (let i = 0; i < yellow; i++) {
        const ev = { type: 'yellow', side: side, teamId: team.id, player: pick(team.players, rng), minute: randInt(rng, 1, maxMinute) };
        events.push(ev); cards[side].yellow.push({ player: ev.player, minute: ev.minute });
      }
      for (let i = 0; i < red; i++) {
        const ev = { type: 'red', side: side, teamId: team.id, player: pick(team.players, rng), minute: randInt(rng, Math.min(35, maxMinute), maxMinute) };
        events.push(ev); cards[side].red.push({ player: ev.player, minute: ev.minute });
      }
    }
    addCards('home', home, hs.yellow, hs.red);
    addCards('away', away, as.yellow, as.red);

    if (elapsed >= 62) {
      ['home', 'away'].forEach(function (side) {
        const team = side === 'home' ? home : away;
        const subMinute = randInt(rng, Math.min(60, maxMinute), maxMinute);
        const outIdx = randInt(rng, 1, Math.max(1, team.players.length - 2));
        events.push({
          type: 'sub', side: side, teamId: team.id,
          playerIn: team.players[4] || team.players[team.players.length - 1],
          playerOut: team.players[outIdx],
          minute: subMinute
        });
      });
    }

    const typeOrder = { goal: 0, red: 1, yellow: 2, sub: 3 };
    events.sort(function (a, b) { return a.minute - b.minute || typeOrder[a.type] - typeOrder[b.type]; });

    /* ---- Shots (coordinates are attacking-team normalised, 0–100) ---- */
    const shots = [];
    function round1(v) { return Math.round(v * 10) / 10; }

    goalEvents.forEach(function (g) {
      const team = g.side === 'home' ? home : away;
      const penalty = g.detail === 'penalty';
      shots.push({
        side: g.side, teamId: team.id, player: g.player, minute: g.minute, outcome: 'goal',
        x: round1(penalty ? 86 : randRange(rng, 76, 92)),
        y: round1(penalty ? 50 : randRange(rng, 38, 62)),
        xg: round1(randRange(rng, 0.18, 0.66)),
        note: penalty ? 'penalty' : null
      });
    });

    function addOtherShots(side, team, goals, onTarget, total) {
      const saved = onTarget - goals;
      const remaining = total - onTarget;
      const blocked = Math.round(remaining * randRange(rng, 0.3, 0.5));
      const offTarget = remaining - blocked;

      for (let i = 0; i < saved; i++) shots.push({
        side: side, teamId: team.id, player: pickScorer(team, rng), minute: randInt(rng, 1, maxMinute), outcome: 'saved',
        x: round1(randRange(rng, 68, 91)), y: round1(randRange(rng, 27, 73)), xg: round1(randRange(rng, 0.06, 0.36)), note: null
      });
      for (let i = 0; i < blocked; i++) shots.push({
        side: side, teamId: team.id, player: pickScorer(team, rng), minute: randInt(rng, 1, maxMinute), outcome: 'blocked',
        x: round1(randRange(rng, 42, 74)), y: round1(randRange(rng, 24, 76)), xg: round1(randRange(rng, 0.03, 0.16)), note: null
      });
      for (let i = 0; i < offTarget; i++) shots.push({
        side: side, teamId: team.id, player: pickScorer(team, rng), minute: randInt(rng, 1, maxMinute), outcome: 'off_target',
        x: round1(randRange(rng, 58, 89)), y: round1(randRange(rng, 15, 85)), xg: round1(randRange(rng, 0.02, 0.14)),
        note: rng() < 0.14 ? 'woodwork' : null
      });
    }
    addOtherShots('home', home, homeGoals, hs.onTarget, hs.shots);
    addOtherShots('away', away, awayGoals, as.onTarget, as.shots);

    shots.sort(function (a, b) { return a.minute - b.minute || (a.side === b.side ? 0 : (a.side === 'home' ? -1 : 1)); });
    shots.forEach(function (shot, i) {
      shot.index = i + 1;
      shot.id = 'shot-' + (i + 1);
      shot.approx = true;
    });

    /* ---- Corners (attacking-team normalised) ---- */
    const corners = [];
    function addCorners(side, team, count) {
      for (let i = 0; i < count; i++) {
        const takerPool = team.players.slice(2).length ? team.players.slice(2) : team.players;
        const fromTop = rng() < 0.5;
        const roll = rng();
        const result = roll < 0.32 ? 'cleared' : roll < 0.56 ? 'shot' : roll < 0.72 ? 'danger' : roll < 0.87 ? 'short' : 'foul';
        corners.push({
          side: side, teamId: team.id, player: pick(takerPool, rng), minute: randInt(rng, 1, maxMinute),
          x: 98.4, y: fromTop ? 2.4 : 97.6,
          targetX: round1(randRange(rng, 71, 86)), targetY: round1(randRange(rng, 29, 71)),
          delivery: rng() < 0.5 ? 'inswinger' : 'outswinger', result: result, approx: true
        });
      }
    }
    addCorners('home', home, hs.corners);
    addCorners('away', away, as.corners);

    corners.sort(function (a, b) { return a.minute - b.minute || (a.side === b.side ? 0 : (a.side === 'home' ? -1 : 1)); });
    corners.forEach(function (corner, i) {
      corner.index = i + 1;
      corner.id = 'corner-' + (i + 1);
    });

    const details = {
      source: 'demo',
      approxCoordinates: true,
      events: events,
      stats: stats,
      cards: cards,
      shots: shots,
      corners: corners
    };
    detailCache[match.id] = details;
    return details;
  }

  /* --------------------------------------------------------------------------
     Public API
     -------------------------------------------------------------------------- */
  function build(now) {
    now = now instanceof Date ? now : new Date();
    const matches = buildMatches(now);
    const standings = {};
    FT.CONFIG.LEAGUES.forEach(function (league) {
      standings[league.id] = getStandings(league.id, now);
    });
    return {
      today: matches.today,
      yesterday: matches.yesterday,
      standings: standings,
      generatedAt: now.toISOString()
    };
  }

  FT.DEMO = {
    TEAMS: TEAMS,
    TEAM_MAP: TEAM_MAP,
    build: build,
    getStandings: getStandings,
    getMatchDetails: getMatchDetails,
    getToday: function (now) { return buildMatches(now || new Date()).today; },
    getYesterday: function (now) { return buildMatches(now || new Date()).yesterday; },
    faDigits: faDigits
  };
})(window);
